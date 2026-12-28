create table public.levelupos_contract_opportunities (
 user_id uuid not null references auth.users(id) on delete cascade,
 contract_key text not null check(contract_key ~ '^[a-z0-9][a-z0-9_-]{1,119}$'),
 notice_id text not null check(char_length(notice_id) between 1 and 180),
 title text not null check(char_length(title) between 1 and 250),
 buyer text not null check(char_length(buyer) between 1 and 200),
 jurisdiction text not null check(jurisdiction in ('federal','state','local','district','other_public')),
 category text not null check(category in ('automation','software','data','engineering','other')),
 notice_type text not null check(notice_type in ('rfp','rfq','ifb','solicitation','rfi','sources_sought','presolicitation','subcontract','other')),
 availability text not null check(availability in ('open','upcoming','unknown','closed')),
 source_status text not null check(source_status in ('listing_checked','documents_checked')),
 eligibility text not null check(eligibility in ('needs_verification','verified','ineligible')),
 published_value text not null check(char_length(published_value) between 1 and 500),
 deadline date,
 deadline_details text not null check(char_length(deadline_details) between 1 and 300),
 source_url text not null check(source_url ~ '^https://[^[:space:]]+$' and char_length(source_url)<=1500),
 checked_at timestamptz not null,
 fit_score integer not null check(fit_score between 0 and 100),
 reason text not null check(char_length(reason) between 1 and 1200),
 requirements text not null check(char_length(requirements) between 1 and 2000),
 blockers text not null check(char_length(blockers) between 1 and 1800),
 next_step text not null check(char_length(next_step) between 1 and 1000),
 review_status text not null default 'new' check(review_status in ('new','saved','dismissed')),
 discovered_on date not null default current_date,
 primary key(user_id,contract_key),
 check(eligibility <> 'verified' or source_status='documents_checked')
);
create index levelupos_contract_owner_rank on public.levelupos_contract_opportunities(user_id,review_status,fit_score desc);
alter table public.levelupos_contract_opportunities enable row level security;
revoke all on public.levelupos_contract_opportunities from public,anon,authenticated,service_role;
grant select on public.levelupos_contract_opportunities to authenticated;
grant update(review_status) on public.levelupos_contract_opportunities to authenticated;
grant select,insert on public.levelupos_contract_opportunities to service_role;
grant update(notice_id,title,buyer,jurisdiction,category,notice_type,availability,source_status,eligibility,published_value,deadline,deadline_details,source_url,checked_at,fit_score,reason,requirements,blockers,next_step) on public.levelupos_contract_opportunities to service_role;
create policy "Contract opportunity owner read" on public.levelupos_contract_opportunities for select to authenticated using ((select auth.uid())=user_id);
create policy "Contract opportunity owner review" on public.levelupos_contract_opportunities for update to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
create table public.levelupos_contract_runs (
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
 check(added+refreshed+rejected<=reviewed),
 check(unresolved<=reviewed)
);
alter table public.levelupos_contract_runs enable row level security;
revoke all on public.levelupos_contract_runs from public,anon,authenticated,service_role;
grant select on public.levelupos_contract_runs to authenticated;
grant select,insert,update on public.levelupos_contract_runs to service_role;
create policy "Contract run owner read" on public.levelupos_contract_runs for select to authenticated using ((select auth.uid())=user_id);
alter table public.levelupos_agent_context drop constraint levelupos_agent_context_scope_check;
alter table public.levelupos_agent_context add constraint levelupos_agent_context_scope_check check(scope in ('sales','career','finance','funding','contracting'));
comment on table public.levelupos_contract_opportunities is 'Private research pipeline only. Federal notices are research-only while federal employment applies; saved rows are not authorizations or bids. All opportunities require independent ethics review.';
