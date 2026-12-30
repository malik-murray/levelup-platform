-- Daily preparation progress is isolated from CRM and never initiates outreach.
begin;
create table public.levelupos_sales_plan_tasks (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day date not null,
  task text not null check (task in ('drafts','top-five','offer','demo','discovery')),
  done boolean not null,
  primary key (user_id, day, task)
);
alter table public.levelupos_sales_plan_tasks enable row level security;
revoke all on public.levelupos_sales_plan_tasks from public, anon, authenticated;
grant select, insert, update on public.levelupos_sales_plan_tasks to authenticated;
create policy sales_plan_select on public.levelupos_sales_plan_tasks for select to authenticated
  using ((select auth.uid()) = user_id);
create policy sales_plan_insert on public.levelupos_sales_plan_tasks for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy sales_plan_update on public.levelupos_sales_plan_tasks for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
-- Explicit user confirmation: a CRM win may be a free founding project.
create table public.levelupos_sales_paid_clients (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  prospect_id uuid not null references public.levelupos_sales_prospects(id) on delete cascade,
  confirmed boolean not null,
  primary key (user_id, prospect_id)
);
alter table public.levelupos_sales_paid_clients enable row level security;
revoke all on public.levelupos_sales_paid_clients from public, anon, authenticated;
grant select, insert, update on public.levelupos_sales_paid_clients to authenticated;
create policy paid_clients_read on public.levelupos_sales_paid_clients for select to authenticated
  using ((select auth.uid()) = user_id);
create policy paid_clients_insert on public.levelupos_sales_paid_clients for insert to authenticated
  with check ((select auth.uid()) = user_id and exists (
    select 1 from public.levelupos_sales_prospects p where p.id = prospect_id and p.user_id = (select auth.uid()) and p.stage = 'won'
  ));
create policy paid_clients_update on public.levelupos_sales_paid_clients for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and exists (
    select 1 from public.levelupos_sales_prospects p where p.id = prospect_id and p.user_id = (select auth.uid()) and p.stage = 'won'
  ));
commit;
