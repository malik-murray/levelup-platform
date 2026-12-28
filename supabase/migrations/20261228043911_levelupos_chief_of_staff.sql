-- Owner-only Chief of Staff planning; no external actions.
create table public.levelupos_chief_tasks (
 user_id uuid not null references auth.users(id) on delete cascade,
 id uuid not null,
 title text not null check(char_length(trim(title)) between 1 and 250),
 scope text not null check(scope in ('personal','sales','career','finance','funding','contracting','markets')),
 due_date date,
 priority text not null default 'normal' check(priority in ('normal','high')),
 completed boolean not null default false,
 version integer not null default 0 check(version>=0),
 created_at timestamptz not null default now(),
 primary key(user_id,id)
);
create index levelupos_chief_tasks_due on public.levelupos_chief_tasks(user_id,completed,due_date);
create table public.levelupos_chief_focus (
 user_id uuid not null references auth.users(id) on delete cascade,
 day date not null,
 scope text check(scope in ('sales','career','finance','funding','contracting','markets')),
 primary key(user_id,day)
);
create table public.levelupos_chief_reviews (
 user_id uuid not null references auth.users(id) on delete cascade,
 day date not null,
 signal_id text not null check(char_length(signal_id) between 1 and 250),
 title text not null check(char_length(title) between 1 and 300),
 primary key(user_id,day,signal_id)
);
alter table public.levelupos_chief_tasks enable row level security;
alter table public.levelupos_chief_focus enable row level security;
alter table public.levelupos_chief_reviews enable row level security;
revoke all on public.levelupos_chief_tasks,public.levelupos_chief_focus,public.levelupos_chief_reviews from public,anon,authenticated;
grant select on public.levelupos_chief_tasks,public.levelupos_chief_focus,public.levelupos_chief_reviews to authenticated;
grant insert(user_id,id,title,scope,due_date,priority) on public.levelupos_chief_tasks to authenticated;
grant update(due_date,priority,completed,version) on public.levelupos_chief_tasks to authenticated;
grant insert(user_id,day,scope),update(scope) on public.levelupos_chief_focus to authenticated;
grant insert(user_id,day,signal_id,title),delete on public.levelupos_chief_reviews to authenticated;
create policy chief_tasks_owner on public.levelupos_chief_tasks for all to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
create policy chief_focus_owner on public.levelupos_chief_focus for all to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
create policy chief_reviews_owner on public.levelupos_chief_reviews for all to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
-- Idempotent Chief delegation into the existing agent inbox.
alter table public.levelupos_agent_questions add column chief_request_id uuid;
create unique index levelupos_agent_questions_chief_request on public.levelupos_agent_questions(user_id,chief_request_id) where chief_request_id is not null;
grant insert(chief_request_id) on public.levelupos_agent_questions to authenticated;
