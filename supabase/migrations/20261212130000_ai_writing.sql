-- AI writing tools: cover letters, interview prep, LinkedIn rewrites, the screening-answer bank,
-- and referral contacts with outreach tracking. RLS on every table, scoped to auth.uid().

-- ---------------------------------------------------------------------------
-- writing_drafts: one saved draft per (user, kind, job). LinkedIn rewrites have no job.
-- ---------------------------------------------------------------------------
create type public.draft_kind as enum ('cover_letter', 'interview_prep', 'linkedin');

create table public.writing_drafts (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  job_id      uuid references public.jobs(id) on delete cascade,
  kind        public.draft_kind not null,
  content     jsonb not null,
  grounding   jsonb,
  model       text check (char_length(model) <= 100),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint writing_drafts_size check (pg_column_size(content) < 256000),
  constraint writing_drafts_job_kind check ((kind = 'linkedin') = (job_id is null)),
  constraint writing_drafts_one unique nulls not distinct (user_id, kind, job_id)
);
create trigger writing_drafts_updated_at before update on public.writing_drafts
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- screening_answers: reusable answers to application questions
-- ---------------------------------------------------------------------------
create table public.screening_answers (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  question    text not null check (char_length(question) between 3 and 1000),
  answer      text not null check (char_length(answer) between 1 and 5000),
  tags        text[] not null default '{}' check (cardinality(tags) <= 10),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index screening_answers_user_idx on public.screening_answers (user_id, updated_at desc);
create trigger screening_answers_updated_at before update on public.screening_answers
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- contacts: people who could refer the user, optionally linked to a job
-- ---------------------------------------------------------------------------
create type public.contact_relationship as enum ('colleague', 'alumni', 'friend', 'recruiter', 'hiring_manager', 'other');
create type public.outreach_status as enum ('not_contacted', 'drafted', 'sent', 'replied', 'referred', 'declined');

create table public.contacts (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references auth.users(id) on delete cascade,
  job_id             uuid references public.jobs(id) on delete set null,
  name               text not null check (char_length(name) between 1 and 200),
  role               text check (char_length(role) <= 200),
  company            text check (char_length(company) <= 200),
  relationship       public.contact_relationship not null default 'other',
  email              text check (char_length(email) <= 254),
  linkedin_url       text check (linkedin_url ~* '^https?://' and char_length(linkedin_url) <= 500),
  notes              text check (char_length(notes) <= 2000),
  status             public.outreach_status not null default 'not_contacted',
  draft_channel      text check (draft_channel in ('linkedin_note', 'linkedin_message', 'email')),
  draft_subject      text check (char_length(draft_subject) <= 200),
  draft_message      text check (char_length(draft_message) <= 5000),
  last_contacted_at  timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index contacts_user_job_idx on public.contacts (user_id, job_id);
create trigger contacts_updated_at before update on public.contacts
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Row-Level Security
-- ---------------------------------------------------------------------------
alter table public.writing_drafts    enable row level security;
alter table public.screening_answers enable row level security;
alter table public.contacts          enable row level security;

do $$
declare t text;
begin
  foreach t in array array['writing_drafts','screening_answers','contacts'] loop
    execute format('create policy %1$s_select_own on public.%1$s for select to authenticated using (user_id = (select auth.uid()))', t);
    execute format('create policy %1$s_insert_own on public.%1$s for insert to authenticated with check (user_id = (select auth.uid()))', t);
    execute format('create policy %1$s_update_own on public.%1$s for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('create policy %1$s_delete_own on public.%1$s for delete to authenticated using (user_id = (select auth.uid()))', t);
  end loop;
end $$;

-- A draft or contact may only point at the user's own job.
create policy writing_drafts_job_own on public.writing_drafts as restrictive for all to authenticated
  using (true)
  with check (job_id is null or exists (select 1 from public.jobs j where j.id = job_id and j.user_id = (select auth.uid())));
create policy contacts_job_own on public.contacts as restrictive for all to authenticated
  using (true)
  with check (job_id is null or exists (select 1 from public.jobs j where j.id = job_id and j.user_id = (select auth.uid())));

revoke all on public.writing_drafts, public.screening_answers, public.contacts from anon;
