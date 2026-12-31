-- Coordination data is advisory until a worker explicitly participates.
-- New tables only; existing approval and agent queues are unchanged.
create table public.levelupos_work_registry (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  work_key text not null check (work_key ~ '^[a-z0-9][a-z0-9:._/-]{0,159}$'),
  title text not null check (length(title) between 1 and 180),
  agent text not null check (agent in ('development','design','sales','finance','fitness','career','funding','contracting','markets','chief','reliability','review')),
  status text not null default 'proposed' check (status in ('proposed','queued','working','testing','blocked','review','completed','cancelled')),
  priority smallint not null default 2 check(priority between 0 and 3),
  development_task_id uuid references public.levelupos_development_tasks(id) on delete set null,
  depends_on uuid[] not null default '{}' check(cardinality(depends_on)<=20),
  pr_number integer check(pr_number>0),
  head_sha text check(head_sha ~ '^[0-9a-f]{40}$'),
  branch text check(length(branch)<=200),
  next_action text not null default '' check(length(next_action)<=1000),
  updated_at timestamptz not null default now(),
  unique(user_id,work_key), unique(user_id,id)
);
create table public.levelupos_work_leases (
  user_id uuid not null,
  resource text not null check(resource ~ '^[a-z0-9][a-z0-9:._/-]{0,239}$'),
  work_id uuid not null,
  lease_token uuid not null,
  acquired_at timestamptz not null default now(),
  heartbeat_at timestamptz not null default now(),
  expires_at timestamptz not null,
  primary key(user_id,resource),
  foreign key(user_id,work_id) references public.levelupos_work_registry(user_id,id) on delete restrict
);
create index levelupos_work_registry_recent on public.levelupos_work_registry(user_id,updated_at desc);
create index levelupos_work_leases_work on public.levelupos_work_leases(user_id,work_id);
alter table public.levelupos_work_registry enable row level security;
alter table public.levelupos_work_leases enable row level security;
revoke all on public.levelupos_work_registry,public.levelupos_work_leases from public,anon,authenticated;
grant select on public.levelupos_work_registry to authenticated;
grant select(user_id,resource,work_id,acquired_at,heartbeat_at,expires_at) on public.levelupos_work_leases to authenticated;
grant select,insert,update,delete on public.levelupos_work_registry,public.levelupos_work_leases to service_role;
create policy work_registry_owner_read on public.levelupos_work_registry for select to authenticated using ((select auth.uid())=user_id);
create policy work_leases_owner_read on public.levelupos_work_leases for select to authenticated using ((select auth.uid())=user_id);
-- Advisory transaction lock serializes all reservation changes per owner. Exact
-- canonical resource names must be declared, including shared subsystem keys.
-- Stale leases fail CLOSED. Reconcile external work before releasing.
create function public.levelupos_work_acquire(p_user uuid,p_work uuid,p_resources text[],p_minutes integer default 30)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare w public.levelupos_work_registry%rowtype;
  token uuid := gen_random_uuid(); t timestamptz := clock_timestamp();
begin
  if p_user is null or p_work is null or p_minutes is null or p_minutes not between 1 and 120
     or p_resources is null or cardinality(p_resources) not between 1 and 100
     or exists(select 1 from unnest(p_resources) r where r is null or r !~ '^[a-z0-9][a-z0-9:._/-]{0,239}$')
     or cardinality(p_resources)<>(select count(distinct r) from unnest(p_resources) r) then
    raise exception 'invalid reservation';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_user::text,94631));
  select * into w from public.levelupos_work_registry where user_id=p_user and id=p_work for update;
  if not found or w.status not in ('queued','working','testing') then return null; end if;
  if w.development_task_id is not null and not exists (
    select 1 from public.levelupos_development_tasks d join public.levelupos_development_settings s using(user_id)
    where d.user_id=p_user and d.id=w.development_task_id and s.enabled
      and d.approved_revision=d.revision and d.approved_at is not null and d.status in ('working','merge_approved')
  ) then return null; end if;
  if exists(select 1 from unnest(w.depends_on) dep where not exists(
    select 1 from public.levelupos_work_registry d where d.user_id=p_user and d.id=dep and d.status='completed'
  )) then return null; end if;
  if exists(select 1 from public.levelupos_work_leases where user_id=p_user and (resource=any(p_resources) or work_id=p_work)) then return null; end if;
  insert into public.levelupos_work_leases(user_id,resource,work_id,lease_token,acquired_at,heartbeat_at,expires_at)
  select p_user,r,p_work,token,t,t,t+make_interval(mins=>p_minutes) from unnest(p_resources) r;
  return token;
end $$;
create function public.levelupos_work_renew(p_user uuid,p_work uuid,p_token uuid,p_minutes integer default 30)
returns boolean language plpgsql security invoker set search_path='' as $$
declare t timestamptz := clock_timestamp();
begin
  if p_minutes is null or p_minutes not between 1 and 120 or p_token is null then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_user::text,94631));
  if not exists(select 1 from public.levelupos_work_leases where user_id=p_user and work_id=p_work and lease_token=p_token)
    or exists(select 1 from public.levelupos_work_leases where user_id=p_user and work_id=p_work and (lease_token<>p_token or expires_at<=t)) then return false; end if;
  if not exists (select 1 from public.levelupos_work_registry w where w.user_id=p_user and w.id=p_work and w.status in ('queued','working','testing') and
      (w.development_task_id is null or exists (select 1 from public.levelupos_development_tasks d join public.levelupos_development_settings s using(user_id)
       where d.user_id=p_user and d.id=w.development_task_id and s.enabled and d.approved_revision=d.revision and d.approved_at is not null and d.status in ('working','merge_approved')))) then return false; end if;
  update public.levelupos_work_leases set heartbeat_at=t,expires_at=t+make_interval(mins=>p_minutes)
  where user_id=p_user and work_id=p_work and lease_token=p_token;
  return found;
end $$;
-- Caller must independently reconcile external activity before releasing an expired lease.
create function public.levelupos_work_release(p_user uuid,p_work uuid,p_token uuid,p_reconciled boolean default false)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user::text,94631));
  if p_token is null or not exists(select 1 from public.levelupos_work_leases where user_id=p_user and work_id=p_work and lease_token=p_token)
     or exists(select 1 from public.levelupos_work_leases where user_id=p_user and work_id=p_work and (lease_token<>p_token or (expires_at<=clock_timestamp() and not coalesce(p_reconciled,false)))) then return false; end if;
  delete from public.levelupos_work_leases where user_id=p_user and work_id=p_work and lease_token=p_token;
  return found;
end $$;
revoke all on function public.levelupos_work_acquire(uuid,uuid,text[],integer), public.levelupos_work_renew(uuid,uuid,uuid,integer), public.levelupos_work_release(uuid,uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.levelupos_work_acquire(uuid,uuid,text[],integer), public.levelupos_work_renew(uuid,uuid,uuid,integer), public.levelupos_work_release(uuid,uuid,uuid,boolean) to service_role;
