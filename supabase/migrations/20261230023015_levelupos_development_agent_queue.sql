-- Private, owner-scoped development queue. Only the trusted worker/server can write.
create table public.levelupos_development_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default false,
  last_checked_at timestamptz,
  last_summary text not null default '',
  updated_at timestamptz not null default now()
);
create table public.levelupos_development_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.levelupos_development_settings(user_id) on delete cascade,
  dedupe_key text not null check (length(dedupe_key) between 1 and 200),
  title text not null check (length(title) between 1 and 180),
  description text not null check (length(description) between 1 and 6000),
  evidence text not null default '' check (length(evidence)<=6000),
  acceptance text not null default '' check (length(acceptance)<=6000),
  severity text not null default 'medium' check (severity in ('critical','high','medium','low')),
  status text not null default 'requested' check (status in ('requested','proposed','approved','working','needs_input','review','merge_approved','completed','declined','blocked')),
  revision integer not null default 1 check (revision>0),
  approved_revision integer,
  approved_at timestamptz,
  question text not null default '' check (length(question)<=4000),
  user_response text not null default '' check (length(user_response)<=4000),
  pr_number integer check (pr_number>0),
  head_sha text check (head_sha ~ '^[a-f0-9]{40}$'),
  tests_passed boolean not null default false,
  validation_summary text not null default '' check (length(validation_summary)<=10000),
  approved_sha text check (approved_sha ~ '^[a-f0-9]{40}$'),
  merge_approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id,dedupe_key),
  check (status not in ('approved','working','review','merge_approved','completed') or
    (approved_revision is not null and approved_revision=revision and approved_at is not null)),
  check (status not in ('review','merge_approved','completed') or
    (pr_number is not null and head_sha is not null and tests_passed and length(validation_summary)>0)),
  check (status not in ('merge_approved','completed') or
    (approved_sha is not null and approved_sha=head_sha and merge_approved_at is not null))
);
create index development_tasks_owner_status on public.levelupos_development_tasks(user_id,status,updated_at desc);
create unique index development_one_working on public.levelupos_development_tasks(user_id) where status='working';
alter table public.levelupos_development_settings enable row level security;
alter table public.levelupos_development_tasks enable row level security;
revoke all on public.levelupos_development_settings, public.levelupos_development_tasks from public,anon,authenticated;
grant select on public.levelupos_development_settings, public.levelupos_development_tasks to authenticated;
grant select,insert,update,delete on public.levelupos_development_settings, public.levelupos_development_tasks to service_role;
create policy development_settings_read_own on public.levelupos_development_settings for select to authenticated using ((select auth.uid())=user_id);
create policy development_tasks_read_own on public.levelupos_development_tasks for select to authenticated using ((select auth.uid())=user_id);

