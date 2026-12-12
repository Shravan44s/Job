-- Job intake & triage: posting metadata for the ghost-job check, salary ranges,
-- one-click skip for triage, and an offers table for side-by-side comparison.

-- ---------------------------------------------------------------------------
-- jobs: when the employer posted it, the advertised pay range, and triage skip
-- ---------------------------------------------------------------------------
alter table public.jobs
  add column posted_at       timestamptz,
  add column salary_min      bigint check (salary_min >= 0),
  add column salary_max      bigint check (salary_max >= 0),
  add column salary_currency text check (salary_currency ~ '^[A-Z]{3}$'),
  add column salary_period   text check (salary_period in ('year','month','hour')),
  add column skipped_at      timestamptz,
  add constraint jobs_salary_range check (salary_min is null or salary_max is null or salary_min <= salary_max);

-- ---------------------------------------------------------------------------
-- offers: one per job, every amount is annual in `currency` (India CTC components included)
-- ---------------------------------------------------------------------------
create table public.offers (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users(id) on delete cascade,
  job_id          uuid not null references public.jobs(id) on delete cascade,
  currency        text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  base            bigint not null check (base >= 0),
  variable        bigint not null default 0 check (variable >= 0),
  variable_payout smallint not null default 100 check (variable_payout between 0 and 200),
  joining_bonus   bigint not null default 0 check (joining_bonus >= 0),
  equity_annual   bigint not null default 0 check (equity_annual >= 0),
  employer_pf     bigint not null default 0 check (employer_pf >= 0),
  gratuity        bigint not null default 0 check (gratuity >= 0),
  insurance       bigint not null default 0 check (insurance >= 0),
  other_benefits  bigint not null default 0 check (other_benefits >= 0),
  deadline        date,
  notes           text check (char_length(notes) <= 2000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (user_id, job_id)
);
create trigger offers_updated_at before update on public.offers
  for each row execute function public.set_updated_at();

alter table public.offers enable row level security;
create policy offers_select_own on public.offers for select to authenticated using (user_id = (select auth.uid()));
create policy offers_insert_own on public.offers for insert to authenticated with check (user_id = (select auth.uid()));
create policy offers_update_own on public.offers for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy offers_delete_own on public.offers for delete to authenticated using (user_id = (select auth.uid()));
-- An offer can only point at the user's own job.
create policy offers_job_own on public.offers as restrictive for all to authenticated
  using (true)
  with check (exists (select 1 from public.jobs j where j.id = job_id and j.user_id = (select auth.uid())));
revoke all on public.offers from anon;
