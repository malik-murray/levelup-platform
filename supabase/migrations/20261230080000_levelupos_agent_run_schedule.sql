-- Observed scheduler metadata only; never changes an agent's cadence or runs an agent.
begin;
create table public.levelupos_agent_run_schedule (
 user_id uuid not null references auth.users(id) on delete cascade,
 scope text not null check(scope in ('sales','career','finance','funding','contracting','markets','design','development','usage','workout')),
 state text not null check(state in ('scheduled','paused','on_demand','unavailable')),
 cadence text check(cadence in ('daily','weekly','hourly')),
 next_run_at timestamptz,
 last_check_at timestamptz,
 verified_at timestamptz not null,
 primary key(user_id,scope),
 check(state='scheduled' or next_run_at is null)
);
alter table public.levelupos_agent_run_schedule enable row level security;
revoke all on public.levelupos_agent_run_schedule from public,anon,authenticated;
grant select on public.levelupos_agent_run_schedule to authenticated;
grant select,insert,update on public.levelupos_agent_run_schedule to service_role;
create policy schedules_read_own on public.levelupos_agent_run_schedule for select to authenticated using ((select auth.uid())=user_id);
commit;
