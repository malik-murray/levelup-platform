create table public.levelupos_funding_opportunities (
    user_id uuid not null references auth.users(id) on delete cascade,
    program_key text not null check (program_key ~ '^[a-z0-9][a-z0-9_-]{1,119}$'),
    title text not null check (char_length(title) between 1 and 200),
    sponsor text not null check (char_length(sponsor) between 1 and 180),
    category text not null check (category in ('automation','hardware','nonprofit','education','other')),
    funding_type text not null check (funding_type in ('grant','matching_grant','convertible_note','loan','equity','competition','technical_assistance','tax_credit','other')),
    availability text not null check (availability in ('open','rolling','upcoming','unknown','closed')),
    eligibility text not null check (eligibility in ('verified','needs_verification','ineligible')),
    award_description text not null check (char_length(award_description) between 1 and 500),
    deadline date,
    source_url text not null check (source_url ~ '^https://[^[:space:]]+$' and char_length(source_url)<=1500),
    checked_at timestamptz not null,
    fit_score integer not null check (fit_score between 0 and 100),
    reason text not null check (char_length(reason) between 1 and 1200),
    requirements text not null check (char_length(requirements) between 1 and 2000),
    blockers text not null default '' check (char_length(blockers)<=1800),
    next_step text not null check (char_length(next_step) between 1 and 1000),
    review_status text not null default 'new' check (review_status in ('new','saved','dismissed')),
    discovered_on date not null default current_date,
    primary key(user_id,program_key),
    check(eligibility <> 'verified' or blockers = '')
);
create index levelupos_funding_owner_rank on public.levelupos_funding_opportunities(user_id,review_status,fit_score desc);
alter table public.levelupos_funding_opportunities enable row level security;
revoke all on public.levelupos_funding_opportunities from public,anon,authenticated,service_role;
grant select on public.levelupos_funding_opportunities to authenticated;
grant update(review_status) on public.levelupos_funding_opportunities to authenticated;
grant select,insert,update on public.levelupos_funding_opportunities to service_role;
create policy "Funding opportunity owner read" on public.levelupos_funding_opportunities for select to authenticated using ((select auth.uid())=user_id);
create policy "Funding opportunity owner review" on public.levelupos_funding_opportunities for update to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);

create table public.levelupos_funding_runs (
    user_id uuid not null references auth.users(id) on delete cascade,
    run_date date not null,
    checked_at timestamptz not null,
    status text not null check(status in ('complete','partial','unavailable')),
    reviewed integer not null check(reviewed>=0),
    added integer not null check(added>=0),
    refreshed integer not null check(refreshed>=0),
    rejected integer not null check(rejected>=0),
    unresolved integer not null check(unresolved>=0),
    coverage text not null check(char_length(coverage) between 1 and 2400),
    primary key(user_id,run_date),
    check(added+refreshed+rejected<=reviewed)
);
alter table public.levelupos_funding_runs enable row level security;
revoke all on public.levelupos_funding_runs from public,anon,authenticated,service_role;
grant select on public.levelupos_funding_runs to authenticated;
grant select,insert,update on public.levelupos_funding_runs to service_role;
create policy "Funding run owner read" on public.levelupos_funding_runs for select to authenticated using ((select auth.uid())=user_id);

create table public.levelupos_agent_context (
    user_id uuid not null references auth.users(id) on delete cascade,
    scope text not null check(scope in ('sales','career','finance','funding')),
    notes text not null default '' check(char_length(notes)<=4000),
    enabled boolean not null default true,
    origin text not null default 'user' check(origin in ('user','chatgpt_summary')),
    updated_at timestamptz not null default now(),
    primary key(user_id,scope)
);
alter table public.levelupos_agent_context enable row level security;
revoke all on public.levelupos_agent_context from public,anon,authenticated,service_role;
grant select,insert,update on public.levelupos_agent_context to authenticated;
grant select on public.levelupos_agent_context to service_role;
create policy "Context owner read" on public.levelupos_agent_context for select to authenticated using ((select auth.uid())=user_id);
create policy "Context owner insert" on public.levelupos_agent_context for insert to authenticated with check ((select auth.uid())=user_id);
create policy "Context owner update" on public.levelupos_agent_context for update to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
comment on table public.levelupos_agent_context is 'User-controlled, scope-limited agent notes. Never a raw ChatGPT history archive; no credentials, account data, or sensitive personal details.';

