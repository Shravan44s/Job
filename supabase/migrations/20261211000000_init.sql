-- JobPilot initial schema.
-- Every user-owned table has RLS enabled and is scoped to auth.uid().
-- Sensitive operations (OAuth token storage, audit writes) are service-role only.


-- ---------------------------------------------------------------------------
-- helpers
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- enums
-- ---------------------------------------------------------------------------
create type public.job_source as enum
  ('manual','greenhouse','lever','ashby','smartrecruiters','workday','linkedin','naukri','email','other');
create type public.apply_method as enum ('email','extension','external');
create type public.application_status as enum
  ('discovered','tailored','queued','approved','submitting','applied','interview','offer','rejected','withdrawn');
create type public.resume_kind as enum ('base','tailored');
create type public.connection_provider as enum ('google','microsoft','extension');
create type public.watch_ats as enum ('greenhouse','lever','ashby','smartrecruiters');

-- ---------------------------------------------------------------------------
-- profiles: one master career record per user (validated by ProfileSchema in app code)
-- ---------------------------------------------------------------------------
create table public.profiles (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  data       jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_data_size check (pg_column_size(data) < 512000)
);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- jobs
-- ---------------------------------------------------------------------------
create table public.jobs (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  source        public.job_source not null,
  external_id   text,
  company       text not null check (char_length(company) between 1 and 200),
  title         text not null check (char_length(title) between 1 and 200),
  location      text check (char_length(location) <= 200),
  description   text not null check (char_length(description) between 30 and 50000),
  apply_url     text check (apply_url ~* '^https?://'),
  apply_email   text,
  apply_method  public.apply_method not null default 'external',
  parsed        jsonb,
  dedupe_key    text not null,
  created_at    timestamptz not null default now(),
  unique (user_id, dedupe_key)
);
create index jobs_user_created_idx on public.jobs (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- resumes (base + one tailored version per job)
-- ---------------------------------------------------------------------------
create table public.resumes (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  kind        public.resume_kind not null,
  job_id      uuid references public.jobs(id) on delete cascade,
  content     jsonb not null,
  ats_score   smallint check (ats_score between 0 and 100),
  ats_report  jsonb,
  base_score  smallint check (base_score between 0 and 100),
  validation  jsonb,
  file_path   text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint resumes_kind_job check ((kind = 'base') = (job_id is null))
);
create index resumes_user_idx on public.resumes (user_id, created_at desc);
alter table public.resumes add constraint resumes_one_per_job unique (user_id, job_id); -- NULL job_ids (base resumes) never conflict
create trigger resumes_updated_at before update on public.resumes
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- apply batches + applications
-- ---------------------------------------------------------------------------
create table public.apply_batches (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  approved_at timestamptz
);

create table public.applications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  job_id      uuid not null references public.jobs(id) on delete cascade,
  resume_id   uuid references public.resumes(id) on delete set null,
  batch_id    uuid references public.apply_batches(id) on delete set null,
  status      public.application_status not null default 'discovered',
  method      public.apply_method not null default 'external',
  approved_at timestamptz,
  applied_at  timestamptz,
  notes       text check (char_length(notes) <= 5000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id, job_id)
);
create index applications_user_status_idx on public.applications (user_id, status);
create trigger applications_updated_at before update on public.applications
  for each row execute function public.set_updated_at();

-- Defence in depth: the database itself refuses illegal status jumps,
-- and nothing can be submitted/applied without an explicit approval timestamp.
create or replace function public.enforce_application_status() returns trigger
language plpgsql as $$
declare
  allowed public.application_status[];
begin
  if tg_op = 'INSERT' then
    if new.status not in ('discovered','tailored','queued') then
      raise exception 'applications must start as discovered, tailored or queued';
    end if;
    new.approved_at := null;
    new.applied_at := null;
    return new;
  end if;

  if new.status = old.status then
    -- approval timestamps can only change through a status change
    new.approved_at := old.approved_at;
    new.applied_at := old.applied_at;
    return new;
  end if;

  allowed := case old.status
    when 'discovered' then array['tailored','queued','withdrawn']
    when 'tailored'   then array['queued','withdrawn']
    when 'queued'     then array['approved','tailored','withdrawn']
    when 'approved'   then array['submitting','queued','withdrawn']
    when 'submitting' then array['applied','approved']
    when 'applied'    then array['interview','offer','rejected','withdrawn']
    when 'interview'  then array['offer','rejected','withdrawn']
    when 'offer'      then array['withdrawn']
    else array[]::text[]
  end::public.application_status[];

  if not (new.status = any(allowed)) then
    raise exception 'invalid application status transition: % -> %', old.status, new.status;
  end if;

  if new.status = 'approved' then
    new.approved_at := now();
  elsif new.status = 'queued' then
    new.approved_at := null;
  else
    new.approved_at := old.approved_at;
  end if;

  if new.status in ('submitting','applied') and new.approved_at is null then
    raise exception 'application must be approved before submission';
  end if;

  new.applied_at := case when new.status = 'applied' then now() else old.applied_at end;
  return new;
end $$;

create trigger applications_status_guard before insert or update on public.applications
  for each row execute function public.enforce_application_status();

-- ---------------------------------------------------------------------------
-- connections: OAuth accounts. Tokens are encrypted by the app (libsodium) before storage,
-- and the ciphertext column is never readable by end users.
-- ---------------------------------------------------------------------------
create table public.connections (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users(id) on delete cascade,
  provider          public.connection_provider not null,
  account_email     text,
  scopes            text[] not null default '{}',
  encrypted_tokens  text,
  status            text not null default 'active' check (status in ('active','revoked','error')),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (user_id, provider, account_email)
);
create trigger connections_updated_at before update on public.connections
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- company watchlist for public ATS job-board discovery
-- ---------------------------------------------------------------------------
create table public.company_watchlist (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  ats          public.watch_ats not null,
  slug         text not null check (slug ~ '^[a-zA-Z0-9_-]{1,100}$'),
  company_name text check (char_length(company_name) <= 200),
  created_at   timestamptz not null default now(),
  unique (user_id, ats, slug)
);

-- ---------------------------------------------------------------------------
-- audit log: append-only, written by the server with the service role
-- ---------------------------------------------------------------------------
create table public.audit_log (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users(id) on delete cascade,
  action     text not null,
  entity     text,
  entity_id  uuid,
  meta       jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index audit_user_idx on public.audit_log (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Row-Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles          enable row level security;
alter table public.jobs              enable row level security;
alter table public.resumes           enable row level security;
alter table public.apply_batches     enable row level security;
alter table public.applications      enable row level security;
alter table public.connections       enable row level security;
alter table public.company_watchlist enable row level security;
alter table public.audit_log         enable row level security;

-- Full CRUD on own rows
do $$
declare t text;
begin
  foreach t in array array['profiles','jobs','resumes','apply_batches','applications','company_watchlist'] loop
    execute format('create policy %1$s_select_own on public.%1$s for select to authenticated using (user_id = (select auth.uid()))', t);
    execute format('create policy %1$s_insert_own on public.%1$s for insert to authenticated with check (user_id = (select auth.uid()))', t);
    execute format('create policy %1$s_update_own on public.%1$s for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('create policy %1$s_delete_own on public.%1$s for delete to authenticated using (user_id = (select auth.uid()))', t);
  end loop;
end $$;

-- A user may only attach their own job/resume/batch to an application.
create policy applications_refs_own on public.applications as restrictive for all to authenticated
  using (true)
  with check (
    exists (select 1 from public.jobs j where j.id = job_id and j.user_id = (select auth.uid()))
    and (resume_id is null or exists (select 1 from public.resumes r where r.id = resume_id and r.user_id = (select auth.uid())))
    and (batch_id is null or exists (select 1 from public.apply_batches b where b.id = batch_id and b.user_id = (select auth.uid())))
  );
create policy resumes_job_own on public.resumes as restrictive for all to authenticated
  using (true)
  with check (job_id is null or exists (select 1 from public.jobs j where j.id = job_id and j.user_id = (select auth.uid())));

-- Connections: users can see and delete (disconnect) their own; only the server writes them.
create policy connections_select_own on public.connections for select to authenticated
  using (user_id = (select auth.uid()));
create policy connections_delete_own on public.connections for delete to authenticated
  using (user_id = (select auth.uid()));
-- Column-level revoke does not override a table-level grant, so drop the table grant
-- and re-grant only the non-secret columns.
revoke all on public.connections from authenticated, anon;
grant select (id, user_id, provider, account_email, scopes, status, created_at, updated_at)
  on public.connections to authenticated;
grant delete on public.connections to authenticated;

-- Audit log: users can read their own history; only the server writes it.
create policy audit_select_own on public.audit_log for select to authenticated
  using (user_id = (select auth.uid()));

-- Nothing is visible to anonymous users.
revoke all on all tables in schema public from anon;

-- ---------------------------------------------------------------------------
-- Storage: private bucket, files live under "<user_id>/..."
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('resumes', 'resumes', false, 10485760,
        array['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do nothing;

create policy resumes_files_select on storage.objects for select to authenticated
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy resumes_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'resumes' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy resumes_files_update on storage.objects for update to authenticated
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy resumes_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = (select auth.uid())::text);
