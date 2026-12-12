/**
 * Runs the real migration against PGlite (Postgres in WASM) with a minimal stub of
 * Supabase's auth/storage schemas and roles, then verifies RLS isolation and the
 * application status guard.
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

describe("row-level security", () => {
  it("users only see their own rows", async () => {
    const jobA = await asUser(A, () => insertJob(A, "a1"));
    expect(jobA.rows).toHaveLength(1);

    const seenByB = await asUser(B, () => db.query("select * from public.jobs"));
    expect(seenByB.rows).toHaveLength(0);

    const seenByA = await asUser(A, () => db.query("select * from public.jobs"));
    expect(seenByA.rows).toHaveLength(1);
  });

  it("users cannot insert rows for someone else", async () => {
    await expect(asUser(B, () => insertJob(A, "forged"))).rejects.toThrow(/row-level security/);
  });

  it("users cannot attach another user's job to their application", async () => {
    const { rows } = await db.query<{ id: string }>(`select id from public.jobs where user_id = $1 limit 1`, [A]);
    await expect(
      asUser(B, () =>
        db.query(`insert into public.applications (user_id, job_id) values ($1, $2)`, [B, rows[0]!.id]),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("anonymous users see nothing", async () => {
    await db.exec("set role anon");
    try {
      await expect(db.query("select * from public.jobs")).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec("reset role");
    }
  });

  it("encrypted OAuth tokens are never readable by users", async () => {
    await db.query(
      `insert into public.connections (user_id, provider, account_email, encrypted_tokens)
       values ($1, 'google', 'a@example.com', 'ciphertext')`,
      [A],
    );
    const safe = await asUser(A, () => db.query("select id, provider, status from public.connections"));
    expect(safe.rows).toHaveLength(1);
    await expect(asUser(A, () => db.query("select encrypted_tokens from public.connections"))).rejects.toThrow(
      /permission denied/,
    );
    await expect(
      asUser(A, () =>
        db.query(`insert into public.connections (user_id, provider) values ($1, 'microsoft')`, [A]),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("storage files are scoped to the user's folder", async () => {
    await expect(
      asUser(B, () => db.query(`insert into storage.objects (bucket_id, name) values ('resumes', $1)`, [`${A}/cv.pdf`])),
    ).rejects.toThrow(/row-level security/);
    const ok = await asUser(A, () =>
      db.query(`insert into storage.objects (bucket_id, name) values ('resumes', $1) returning id`, [`${A}/cv.pdf`]),
    );
    expect(ok.rows).toHaveLength(1);
  });
});

describe("resumes", () => {
  it("supports upsert of one tailored resume per job (as the app does)", async () => {
    await asUser(A, async () => {
      const job = await insertJob(A, "r1");
      const jobId = job.rows[0]!.id;
      const upsert = (score: number) =>
        db.query<{ id: string }>(
          `insert into public.resumes (user_id, kind, job_id, content, ats_score) values ($1, 'tailored', $2, '{}', $3)
           on conflict (user_id, job_id) do update set ats_score = excluded.ats_score returning id`,
          [A, jobId, score],
        );
      const first = await upsert(50);
      const second = await upsert(80);
      expect(second.rows[0]!.id).toBe(first.rows[0]!.id);
      // many base resumes (job_id null) are allowed
      await db.query(`insert into public.resumes (user_id, kind, content) values ($1, 'base', '{}'), ($1, 'base', '{}')`, [A]);
    });
  });

  it("rejects a tailored resume without a job", async () => {
    await expect(
      asUser(A, () => db.query(`insert into public.resumes (user_id, kind, content) values ($1, 'tailored', '{}')`, [A])),
    ).rejects.toThrow(/resumes_kind_job/);
  });
});

describe("application status guard", () => {
  async function newApplication(key: string): Promise<string> {
    return asUser(A, async () => {
      const job = await insertJob(A, key);
      const app = await db.query<{ id: string }>(
        `insert into public.applications (user_id, job_id, status) values ($1, $2, 'queued') returning id`,
        [A, job.rows[0]!.id],
      );
      return app.rows[0]!.id;
    });
  }
  const setStatus = (id: string, status: string) =>
    asUser(A, () =>
      db.query<{ status: string; approved_at: string | null; applied_at: string | null }>(
        `update public.applications set status = $2 where id = $1 returning status, approved_at, applied_at`,
        [id, status],
      ),
    );

  it("cannot skip approval", async () => {
    const id = await newApplication("s1");
    await expect(setStatus(id, "submitting")).rejects.toThrow(/invalid application status transition/);
    await expect(setStatus(id, "applied")).rejects.toThrow(/invalid application status transition/);
  });

  it("cannot be inserted already approved or applied", async () => {
    await expect(
      asUser(A, async () => {
        const job = await insertJob(A, "s2");
        await db.query(`insert into public.applications (user_id, job_id, status) values ($1, $2, 'applied')`, [
          A,
          job.rows[0]!.id,
        ]);
      }),
    ).rejects.toThrow(/must start as/);
  });

  it("cannot forge approved_at without a status change", async () => {
    const id = await newApplication("s3");
    const r = await asUser(A, () =>
      db.query<{ approved_at: string | null }>(
        `update public.applications set approved_at = now() where id = $1 returning approved_at`,
        [id],
      ),
    );
    expect(r.rows[0]!.approved_at).toBeNull();
  });

  it("follows the approved path and stamps timestamps", async () => {
    const id = await newApplication("s4");
    const approved = await setStatus(id, "approved");
    expect(approved.rows[0]!.approved_at).not.toBeNull();
    await setStatus(id, "submitting");
    const applied = await setStatus(id, "applied");
    expect(applied.rows[0]!.applied_at).not.toBeNull();
    await setStatus(id, "interview");
  });
});

describe("job intake: salary, skip and offers", () => {
  it("stores pay ranges and rejects an inverted range", async () => {
    await asUser(A, async () => {
      const job = await insertJob(A, "pay1");
      const id = job.rows[0]!.id;
      const r = await db.query<{ salary_max: string }>(
        `update public.jobs set salary_min = 1800000, salary_max = 2400000, salary_currency = 'INR', salary_period = 'year',
           skipped_at = now(), posted_at = now() - interval '40 days' where id = $1 returning salary_max`,
        [id],
      );
      expect(Number(r.rows[0]!.salary_max)).toBe(2400000);
      await expect(db.query(`update public.jobs set salary_min = 3000000 where id = $1`, [id])).rejects.toThrow(/jobs_salary_range/);
    });
  });

  it("offers are private and can only point at the user's own job", async () => {
    const jobA = (await asUser(A, () => insertJob(A, "offer1"))).rows[0]!.id;
    const upsert = (base: number) =>
      db.query<{ id: string }>(
        `insert into public.offers (user_id, job_id, base, employer_pf) values ($1, $2, $3, 96000)
         on conflict (user_id, job_id) do update set base = excluded.base returning id`,
        [A, jobA, base],
      );
    const first = await asUser(A, () => upsert(2000000));
    const second = await asUser(A, () => upsert(2200000));
    expect(second.rows[0]!.id).toBe(first.rows[0]!.id);

    expect((await asUser(B, () => db.query("select * from public.offers"))).rows).toHaveLength(0);
    await expect(
      asUser(B, () => db.query(`insert into public.offers (user_id, job_id, base) values ($1, $2, 1)`, [B, jobA])),
    ).rejects.toThrow(/row-level security/);
  });
});

describe("resumes.tailor_engine", () => {
  it("defaults to heuristic and only accepts known engines", async () => {
    const job = await asUser(A, () => insertJob(A, "engine"));
    const jobId = job.rows[0]!.id;
    const ins = (engine: string | null) =>
      asUser(A, () =>
        db.query<{ tailor_engine: string }>(
          engine === null
            ? `insert into public.resumes (user_id, kind, job_id, content) values ($1, 'tailored', $2, '{}') returning tailor_engine`
            : `insert into public.resumes (user_id, kind, job_id, content, tailor_engine) values ($1, 'tailored', $2, '{}', $3) returning tailor_engine`,
          engine === null ? [A, jobId] : [A, jobId, engine],
        ),
      );
    await expect(ins("gpt")).rejects.toThrow(/resumes_tailor_engine_check/);
    expect((await ins(null)).rows[0]!.tailor_engine).toBe("heuristic");
  });
});
