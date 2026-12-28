begin;
create table public.levelupos_business_records (
 id uuid primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 kind text not null check (kind in ('client','project','milestone','transaction','goal')),
 title text not null check (length(btrim(title)) between 1 and 160),
 status text not null,
 notes text not null default '' check(length(notes)<=2000),
 contact text not null default '' check(length(contact)<=200),
 parent_id uuid,
 due_date date,
 event_date date,
 amount_cents integer not null default 0 check(amount_cents between 0 and 1000000000),
 progress integer not null default 0 check(progress between 0 and 100),
 metric text check(metric in ('contacts','replies','discoveries','wins','revenue','profit','mrr')),
 target integer not null default 0 check(target between 0 and 1000000000),
 period_start date,
 period_end date,
 version integer not null default 0 check(version>=0),
 last_request uuid not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(user_id,id),
 foreign key(user_id,parent_id) references public.levelupos_business_records(user_id,id),
 check(parent_id is distinct from id),
 check((kind in ('project','milestone') and ((status='complete' and progress=100) or (status<>'complete' and progress<100))) or (kind not in ('project','milestone') and progress=0)),
 check(kind in ('client','transaction') or amount_cents=0),
 check(kind='goal' or (target=0 and period_start is null and period_end is null)),
 check(kind='client' or contact=''),
 check (
  (kind='client' and status in ('active','prospective','paused','closed') and parent_id is null and event_date is null and metric is null)
  or (kind='project' and status in ('planned','active','blocked','complete','archived') and event_date is null and metric is null)
  or (kind='milestone' and status in ('planned','active','blocked','complete','archived') and parent_id is not null and event_date is null and metric is null)
  or (kind='transaction' and status in ('revenue','expense','void') and event_date is not null and amount_cents>0 and parent_id is null and metric is null and due_date is null)
  or (kind='goal' and status in ('active','archived') and metric is not null and target>0 and period_start is not null and period_end>=period_start and parent_id is null and event_date is null and due_date is null)
 )
);
create index business_owner_kind_due on public.levelupos_business_records(user_id,kind,due_date);
create index business_owner_parent on public.levelupos_business_records(user_id,parent_id) where parent_id is not null;
create index business_owner_cash_date on public.levelupos_business_records(user_id,event_date) where kind='transaction';
alter table public.levelupos_business_records enable row level security;
revoke all on public.levelupos_business_records from public,anon,authenticated;
grant select,insert on public.levelupos_business_records to authenticated;
grant update(title,status,notes,contact,parent_id,due_date,event_date,amount_cents,progress,metric,target,period_start,period_end,version,last_request,updated_at) on public.levelupos_business_records to authenticated;
create policy business_read on public.levelupos_business_records for select to authenticated using ((select auth.uid())=user_id);
create policy business_insert on public.levelupos_business_records for insert to authenticated with check ((select auth.uid())=user_id);
create policy business_update on public.levelupos_business_records for update to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
-- Preserve the existing memory rows; allow bounded serialized business drafts.
do $$ begin
 if to_regclass('public.levelupos_chief_memory') is not null then
  alter table public.levelupos_chief_memory drop constraint if exists levelupos_chief_memory_context_check;
  alter table public.levelupos_chief_memory add constraint levelupos_chief_memory_context_check check(jsonb_typeof(context)='object' and octet_length(context::text)<=20000);
 end if;
end $$;
commit;
