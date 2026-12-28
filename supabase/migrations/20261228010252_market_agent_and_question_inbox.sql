-- Market briefings and shared agent question inbox; owner-only access.
alter table public.levelupos_agent_context drop constraint levelupos_agent_context_scope_check;
alter table public.levelupos_agent_context add constraint levelupos_agent_context_scope_check check (scope in ('sales','career','finance','funding','contracting','markets'));

create table public.levelupos_market_reports (
 user_id uuid not null references auth.users(id) on delete cascade,
 report_date date not null,
 checked_at timestamptz not null default now(),
 window_start date not null,
 window_end date not null,
 status text not null check (status in ('complete','partial','unavailable')),
 watchlist_count integer not null check (watchlist_count >= 0),
 assets jsonb not null default '[]'::jsonb check (jsonb_typeof(assets)='array'),
 finance_status text not null check (finance_status in ('complete','partial','unavailable')),
 finance_context text not null check (char_length(finance_context)<=5000),
 moves jsonb not null default '[]'::jsonb check (jsonb_typeof(moves)='array'),
 coverage text not null check (char_length(coverage)<=4000),
 primary key(user_id, report_date),
 check(window_start<=window_end and window_end<=report_date)
);
alter table public.levelupos_market_reports enable row level security;
revoke all on public.levelupos_market_reports from anon, authenticated;
grant select on public.levelupos_market_reports to authenticated;
grant select,insert,update on public.levelupos_market_reports to service_role;
create policy market_reports_owner_read on public.levelupos_market_reports for select to authenticated using ((select auth.uid())=user_id);

create table public.levelupos_agent_questions (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 scope text not null check (scope in ('sales','career','finance','funding','contracting','markets')),
 question text not null check (char_length(trim(question)) between 1 and 1500),
 created_at timestamptz not null default now(),
 status text not null default 'pending' check (status in ('pending','answered')),
 answer text check (char_length(answer)<=8000),
 sources jsonb not null default '[]'::jsonb check (jsonb_typeof(sources)='array'),
 answered_at timestamptz,
 check ((status='pending' and answer is null and answered_at is null and sources='[]'::jsonb) or (status='answered' and nullif(trim(answer),'') is not null and answered_at is not null))
);
create index levelupos_agent_questions_owner_created on public.levelupos_agent_questions(user_id,created_at desc);
create index levelupos_agent_questions_owner_pending on public.levelupos_agent_questions(user_id,created_at) where status='pending';
alter table public.levelupos_agent_questions enable row level security;
revoke all on public.levelupos_agent_questions from anon, authenticated;
grant select on public.levelupos_agent_questions to authenticated;
grant insert(user_id,scope,question) on public.levelupos_agent_questions to authenticated;
grant select on public.levelupos_agent_questions to service_role;
grant update(status,answer,sources,answered_at) on public.levelupos_agent_questions to service_role;
create policy agent_questions_owner_read on public.levelupos_agent_questions for select to authenticated using ((select auth.uid())=user_id);
create policy agent_questions_owner_insert on public.levelupos_agent_questions for insert to authenticated with check ((select auth.uid())=user_id and status='pending');
