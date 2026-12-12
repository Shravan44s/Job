/**
 * Pipeline tracking tables: application history trigger, interviews, rejections, weekly goals.
 * Runs every migration against PGlite with the same minimal Supabase stub as rls.test.ts.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const A = "00000000-0000-0000-0000-0000000000a1";
const B = "00000000-0000-0000-0000-0000000000b1";

const SUPABASE_STUB = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean,
  file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as
  $$ select string_to_array(name, '/') $$;
grant usage on schema public, auth, storage to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
grant all on storage.objects to authenticated;
`;

let db: PGlite;

async function asUser<T>(uid: string, fn: () => Promise<T>): Promise<T> {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false);`);
  try {
    return await fn();
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  }
}

/** Create a job + application for `uid` and walk it to "applied". */
async function appliedApplication(uid: string, key: string): Promise<string> {
  return asUser(uid, async () => {
    const job = await db.query<{ id: string }>(
      `insert into public.jobs (user_id, source, company, title, description, dedupe_key)
       values ($1, 'manual', 'Acme', 'Engineer', repeat('x', 40), $2) returning id`,
      [uid, key],
    );
    const app = await db.query<{ id: string }>(
      `insert into public.applications (user_id, job_id, status) values ($1, $2, 'queued') returning id`,
      [uid, job.rows[0]!.id],
    );
    const id = app.rows[0]!.id;
    for (const s of ["approved", "submitting", "applied"]) {
      await db.query(`update public.applications set status = $2 where id = $1`, [id, s]);
    }
    return id;
  });
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STUB);
  const dir = join(import.meta.dirname, "..", "migrations");
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(join(dir, f), "utf8"));
  }
  await db.exec(`insert into auth.users values ('${A}'), ('${B}')`);
});

describe("application history", () => {
  it("records status changes from applied onwards, as the user", async () => {
    const id = await appliedApplication(A, "h1");
    await asUser(A, () => db.query(`update public.applications set status = 'interview' where id = $1`, [id]));
    const { rows } = await asUser(A, () =>
      db.query<{ kind: string; from_status: string | null; to_status: string }>(
        `select kind, from_status, to_status from public.application_events where application_id = $1 order by created_at, to_status`,
        [id],
      ),
    );
    expect(rows.map((r) => `${r.from_status}->${r.to_status}`)).toEqual(["submitting->applied", "applied->interview"]);
    expect(rows.every((r) => r.kind === "status_change")).toBe(true);
  });

  it("lets users log follow-ups but not forge status history", async () => {
    const id = await appliedApplication(A, "h2");
    await asUser(A, () =>
      db.query(`insert into public.application_events (user_id, application_id, kind) values ($1, $2, 'follow_up')`, [A, id]),
    );
    await expect(
      asUser(A, () =>
        db.query(
          `insert into public.application_events (user_id, application_id, kind, to_status) values ($1, $2, 'status_change', 'offer')`,
          [A, id],
        ),
      ),
    ).rejects.toThrow(/row-level security/);
    await expect(
      asUser(A, () => db.query(`update public.application_events set note = 'x' where application_id = $1`, [id])),
    ).rejects.toThrow(/permission denied/);
    const del = await asUser(A, () =>
      db.query(`delete from public.application_events where application_id = $1 and kind = 'status_change'`, [id]),
    );
    expect(del.affectedRows).toBe(0);
  });

  it("other users cannot see or attach events", async () => {
    const id = await appliedApplication(A, "h3");
    const seen = await asUser(B, () => db.query(`select * from public.application_events where application_id = $1`, [id]));
    expect(seen.rows).toHaveLength(0);
    await expect(
      asUser(B, () =>
        db.query(`insert into public.application_events (user_id, application_id, kind) values ($1, $2, 'note')`, [B, id]),
      ),
    ).rejects.toThrow(/row-level security/);
  });
});

describe("interviews, rejections and goals", () => {
  it("scopes interviews to the owner's applications", async () => {
    const id = await appliedApplication(A, "i1");
    const insert = (uid: string) =>
      db.query(
        `insert into public.interviews (user_id, application_id, round, starts_at) values ($1, $2, 'Tech 1', now() + interval '2 days')`,
        [uid, id],
      );
    await asUser(A, () => insert(A));
    await expect(asUser(B, () => insert(B))).rejects.toThrow(/row-level security/);
    const seen = await asUser(B, () => db.query(`select * from public.interviews`));
    expect(seen.rows).toHaveLength(0);
  });

  it("allows one rejection record per application with known reasons", async () => {
    const id = await appliedApplication(A, "r1");
    const insert = (reason: string) =>
      asUser(A, () =>
        db.query(`insert into public.rejections (user_id, application_id, stage, reason) values ($1, $2, 'technical', $3)`, [
          A,
          id,
          reason,
        ]),
      );
    await expect(insert("vibes")).rejects.toThrow(/check constraint/);
    await insert("skills_gap");
    await expect(insert("other")).rejects.toThrow(/unique/);
  });

  it("weekly goals start on Monday, one per week", async () => {
    const insert = (week: string) =>
      asUser(A, () =>
        db.query(`insert into public.weekly_goals (user_id, week_start, applications) values ($1, $2, 10)`, [A, week]),
      );
    await expect(insert("2026-12-09")).rejects.toThrow(/check constraint/); // a Wednesday
    await insert("2026-12-07");
    await expect(insert("2026-12-07")).rejects.toThrow(/unique/);
  });
});
