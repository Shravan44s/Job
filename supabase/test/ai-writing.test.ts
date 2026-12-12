/**
 * RLS and constraints for the AI writing tables (writing_drafts, screening_answers, contacts),
 * run against every migration on PGlite with the same Supabase stub as rls.test.ts.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const A = "00000000-0000-0000-0000-00000000000a";
const B = "00000000-0000-0000-0000-00000000000b";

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
-- Supabase's default privileges: API roles get table access, RLS does the filtering.
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
grant all on storage.objects to authenticated;
`;

let db: PGlite;

/** Run statements as an authenticated user, like PostgREST does with the user's JWT. */
async function asUser<T>(uid: string, fn: () => Promise<T>): Promise<T> {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false);`);
  try {
    return await fn();
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  }
}

const insertJob = (uid: string, key: string) =>
  db.query<{ id: string }>(
    `insert into public.jobs (user_id, source, company, title, description, dedupe_key)
     values ($1, 'manual', 'Acme', 'Engineer', repeat('x', 40), $2) returning id`,
    [uid, key],
  );

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STUB);
  const dir = join(import.meta.dirname, "..", "migrations");
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(join(dir, f), "utf8"));
  }
  await db.exec(`insert into auth.users values ('${A}'), ('${B}')`);
});

describe("AI writing tables", () => {
  it("keeps drafts, saved answers and contacts private to their owner", async () => {
    const jobId = (await asUser(A, () => insertJob(A, "w1"))).rows[0]!.id;
    await asUser(A, async () => {
      await db.query(`insert into public.writing_drafts (user_id, job_id, kind, content) values ($1, $2, 'cover_letter', '{}')`, [A, jobId]);
      await db.query(`insert into public.screening_answers (user_id, question, answer) values ($1, 'Notice period?', '30 days')`, [A]);
      await db.query(`insert into public.contacts (user_id, job_id, name) values ($1, $2, 'Priya')`, [A, jobId]);
    });
    for (const t of ["writing_drafts", "screening_answers", "contacts"]) {
      const seenByB = await asUser(B, () => db.query(`select * from public.${t}`));
      expect(seenByB.rows, t).toHaveLength(0);
      const seenByA = await asUser(A, () => db.query(`select * from public.${t}`));
      expect(seenByA.rows, t).toHaveLength(1);
    }
  });

  it("rejects drafts and contacts that point at another user's job", async () => {
    const jobA = (await db.query<{ id: string }>(`select id from public.jobs where user_id = $1 limit 1`, [A])).rows[0]!.id;
    await expect(
      asUser(B, () => db.query(`insert into public.writing_drafts (user_id, job_id, kind, content) values ($1, $2, 'interview_prep', '{}')`, [B, jobA])),
    ).rejects.toThrow(/row-level security/);
    await expect(
      asUser(B, () => db.query(`insert into public.contacts (user_id, job_id, name) values ($1, $2, 'X')`, [B, jobA])),
    ).rejects.toThrow(/row-level security/);
  });

  it("keeps one draft per kind and job, and one LinkedIn draft per user", async () => {
    await asUser(A, async () => {
      const upsertLinkedIn = (v: string) =>
        db.query<{ id: string }>(
          `insert into public.writing_drafts (user_id, kind, content) values ($1, 'linkedin', $2)
           on conflict (user_id, kind, job_id) do update set content = excluded.content returning id`,
          [A, JSON.stringify({ v })],
        );
      const first = await upsertLinkedIn("a");
      const second = await upsertLinkedIn("b");
      expect(second.rows[0]!.id).toBe(first.rows[0]!.id);
    });
    await expect(
      asUser(A, () => db.query(`insert into public.writing_drafts (user_id, kind, content) values ($1, 'cover_letter', '{}')`, [A])),
    ).rejects.toThrow(/writing_drafts_job_kind/);
  });

  it("hides the tables from anonymous users", async () => {
    await db.exec("set role anon");
    try {
      await expect(db.query("select * from public.contacts")).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec("reset role");
    }
  });
});
