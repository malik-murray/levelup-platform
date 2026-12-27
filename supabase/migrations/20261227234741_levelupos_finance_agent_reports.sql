create table public.levelupos_finance_reports (
    user_id uuid not null references auth.users(id) on delete cascade,
    report_date date not null,
    source text not null default 'chatgpt_finances_v1' check (source = 'chatgpt_finances_v1'),
    status text not null check (status in ('complete','partial','unavailable')),
    checked_at timestamptz not null default now(),
    spending_through date,
    comparison_through date,
    current_spending numeric(16,2),
    prior_spending numeric(16,2),
    net_worth numeric(16,2),
    net_worth_as_of date,
    categories jsonb not null default '[]'::jsonb check (jsonb_typeof(categories)='array' and jsonb_array_length(categories)<=40 and octet_length(categories::text)<=14000),
    actions jsonb not null default '[]'::jsonb check (jsonb_typeof(actions)='array' and jsonb_array_length(actions)<=8 and octet_length(actions::text)<=6000),
    coverage text not null check (char_length(coverage) between 1 and 1800),
    primary key(user_id, report_date),
    check ((current_spending is null) = (spending_through is null)),
    check ((prior_spending is null) = (comparison_through is null)),
    check (prior_spending is null or current_spending is not null),
    check ((net_worth is null) = (net_worth_as_of is null)),
    check (spending_through is null or spending_through <= report_date),
    check (comparison_through is null or comparison_through < spending_through),
    check (net_worth_as_of is null or net_worth_as_of <= report_date),
    check (status <> 'unavailable' or (current_spending is null and prior_spending is null and net_worth is null and categories='[]'::jsonb))
);
alter table public.levelupos_finance_reports enable row level security;
revoke all on public.levelupos_finance_reports from public, anon, authenticated, service_role;
grant select on public.levelupos_finance_reports to authenticated;
grant select, insert, update on public.levelupos_finance_reports to service_role;
create policy "Finance agent report owner read" on public.levelupos_finance_reports
for select to authenticated using ((select auth.uid()) = user_id);
comment on table public.levelupos_finance_reports is 'Private, aggregate-only ChatGPT weekly Finances reports. Not a transaction ledger. No credentials, account identifiers or raw transactions.';
