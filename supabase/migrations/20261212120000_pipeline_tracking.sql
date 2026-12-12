-- Pipeline tracking: application history, follow-ups, interviews, rejection reasons, weekly goals.
-- Additive only: new tables/types/trigger. Nothing existing is altered.

-- ---------------------------------------------------------------------------
-- application_events: an append-only timeline per application.
--   status_change  written by a trigger whenever an application moves past review
--   follow_up      the user nudged the employer
--   response       the employer replied (resets the "ghosted" clock)
--   note           free-form log entry
-- ---------------------------------------------------------------------------
create type public.application_event_kind as enum ('status_change','follow_up','response','note');

create table public.application_events (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users(id) on delete cascade,
  application_id uuid not null references public.applications(id) on delete cascade,
  kind           public.application_event_kind not null,
  from_status    public.application_status,
  to_status      public.application_status,
  note           text check (char_length(note) <= 1000),
  occurred_at    timestamptz not null default now(),
  created_at     timestamptz not null default now(),
  constraint application_events_status_shape check ((kind = 'status_change') = (to_status is not null))
);
create index application_events_app_idx on public.application_events (application_id, occurred_at desc);
create index application_events_user_idx on public.application_events (user_id, occurred_at desc);

create or replace function public.log_application_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('applied','interview','offer','rejected','withdrawn')
     and (tg_op = 'INSERT' or new.status is distinct from old.status) then
    insert into public.application_events (user_id, application_id, kind, from_status, to_status)
    values (new.user_id, new.id, 'status_change',
            case when tg_op = 'UPDATE' then old.status end, new.status);
  end if;
  return null;
end $$;
revoke execute on function public.log_application_status() from public;

create trigger applications_log_status after insert or update of status on public.applications
  for each row execute function public.log_application_status();

-- ---------------------------------------------------------------------------
-- interviews
-- ---------------------------------------------------------------------------
create table public.interviews (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users(id) on delete cascade,
  application_id   uuid not null references public.applications(id) on delete cascade,
  round            text not null check (char_length(round) between 1 and 100),
  kind             text not null default 'video'
                   check (kind in ('phone','video','onsite','technical','hr','other')),
  starts_at        timestamptz not null,
  duration_minutes smallint not null default 60 check (duration_minutes between 5 and 600),
  location         text check (char_length(location) <= 500),
  notes            text check (char_length(notes) <= 5000),
  prep_done        boolean not null default false,
  outcome          text not null default 'pending'
                   check (outcome in ('pending','passed','failed','cancelled')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index interviews_user_start_idx on public.interviews (user_id, starts_at);
create trigger interviews_updated_at before update on public.interviews
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- rejections: at what stage and why an application ended
-- ---------------------------------------------------------------------------
create table public.rejections (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users(id) on delete cascade,
  application_id uuid not null references public.applications(id) on delete cascade,
  stage          text not null
                 check (stage in ('application','recruiter_screen','technical','onsite','final','offer')),
  reason         text not null
                 check (reason in ('no_response','skills_gap','experience_level','position_filled',
                                   'compensation','location','culture_fit','other','unknown')),
  note           text check (char_length(note) <= 1000),
  created_at     timestamptz not null default now(),
  unique (application_id)
);
create index rejections_user_idx on public.rejections (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- weekly_goals: one row per user per ISO week (week_start is a Monday)
-- ---------------------------------------------------------------------------
create table public.weekly_goals (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users(id) on delete cascade,
  week_start        date not null check (extract(isodow from week_start) = 1),
  applications      smallint not null default 0 check (applications between 0 and 200),
  follow_ups        smallint not null default 0 check (follow_ups between 0 and 200),
  interviews_prepped smallint not null default 0 check (interviews_prepped between 0 and 50),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (user_id, week_start)
);
create trigger weekly_goals_updated_at before update on public.weekly_goals
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Row-Level Security
-- ---------------------------------------------------------------------------
alter table public.application_events enable row level security;
alter table public.interviews         enable row level security;
alter table public.rejections         enable row level security;
alter table public.weekly_goals       enable row level security;

do $$
declare t text;
begin
  foreach t in array array['interviews','rejections','weekly_goals'] loop
    execute format('create policy %1$s_select_own on public.%1$s for select to authenticated using (user_id = (select auth.uid()))', t);
    execute format('create policy %1$s_insert_own on public.%1$s for insert to authenticated with check (user_id = (select auth.uid()))', t);
    execute format('create policy %1$s_update_own on public.%1$s for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('create policy %1$s_delete_own on public.%1$s for delete to authenticated using (user_id = (select auth.uid()))', t);
  end loop;
end $$;

-- Events: read own; write only user-authored kinds; status history is trigger-only and immutable.
create policy application_events_select_own on public.application_events for select to authenticated
  using (user_id = (select auth.uid()));
create policy application_events_insert_own on public.application_events for insert to authenticated
  with check (user_id = (select auth.uid()) and kind <> 'status_change');
create policy application_events_delete_own on public.application_events for delete to authenticated
  using (user_id = (select auth.uid()) and kind <> 'status_change');
revoke update on public.application_events from authenticated, anon;

-- A user may only attach these rows to their own application.
create policy application_events_app_own on public.application_events as restrictive for all to authenticated
  using (true)
  with check (exists (select 1 from public.applications a where a.id = application_id and a.user_id = (select auth.uid())));
create policy interviews_app_own on public.interviews as restrictive for all to authenticated
  using (true)
  with check (exists (select 1 from public.applications a where a.id = application_id and a.user_id = (select auth.uid())));
create policy rejections_app_own on public.rejections as restrictive for all to authenticated
  using (true)
  with check (exists (select 1 from public.applications a where a.id = application_id and a.user_id = (select auth.uid())));

revoke all on public.application_events, public.interviews, public.rejections, public.weekly_goals from anon;
