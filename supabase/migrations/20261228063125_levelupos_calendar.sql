create table public.levelupos_calendar_sources (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 label text not null check (char_length(label) between 1 and 80),
 provider text not null check (provider in ('google','icloud','outlook','import')),
 last_synced_at timestamptz,
 next_sync_at timestamptz,
 status text not null default 'pending' check (status in ('pending','ready','error')),
 created_at timestamptz not null default now(),
 unique(user_id,id)
);
create index levelupos_calendar_sources_owner on public.levelupos_calendar_sources(user_id);
create index levelupos_calendar_sources_due on public.levelupos_calendar_sources(next_sync_at) where next_sync_at is not null;
create table public.levelupos_calendar_feed_secrets (
 source_id uuid primary key,
 user_id uuid not null,
 encrypted_url text not null,
 foreign key(user_id,source_id) references public.levelupos_calendar_sources(user_id,id) on delete cascade
);
create table public.levelupos_calendar_events (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 source_id uuid,
 external_key text,
 title text not null check (char_length(title) between 1 and 240),
 starts_at timestamptz not null,
 ends_at timestamptz not null check(ends_at > starts_at),
 all_day boolean not null default false,
 busy boolean not null default true,
 reminder_minutes integer[] not null default array[15] check (reminder_minutes <@ array[5,10,15,30,60,120,1440] and cardinality(reminder_minutes)<=8),
 created_at timestamptz not null default now(),
 foreign key(user_id,source_id) references public.levelupos_calendar_sources(user_id,id) on delete cascade,
 check ((source_id is null) = (external_key is null)),
 unique(user_id,source_id,external_key)
);
create index levelupos_calendar_events_time on public.levelupos_calendar_events(user_id,starts_at,ends_at);
create index levelupos_calendar_events_upcoming on public.levelupos_calendar_events(starts_at);
create table public.levelupos_calendar_deliveries (
 event_id uuid not null references public.levelupos_calendar_events(id) on delete cascade,
 fire_at timestamptz not null,
 status text not null default 'claimed' check(status in ('claimed','sent','failed','skipped')),
 created_at timestamptz not null default now(),
 primary key(event_id,fire_at)
);
alter table public.levelupos_calendar_sources enable row level security;
alter table public.levelupos_calendar_feed_secrets enable row level security;
alter table public.levelupos_calendar_events enable row level security;
alter table public.levelupos_calendar_deliveries enable row level security;
revoke all on public.levelupos_calendar_sources,public.levelupos_calendar_feed_secrets,public.levelupos_calendar_events,public.levelupos_calendar_deliveries from anon, authenticated, public;
grant select on public.levelupos_calendar_sources,public.levelupos_calendar_events to authenticated;
grant insert,update,delete on public.levelupos_calendar_events to authenticated;
grant all on public.levelupos_calendar_sources, public.levelupos_calendar_feed_secrets, public.levelupos_calendar_events, public.levelupos_calendar_deliveries to service_role;
create policy calendar_sources_read on public.levelupos_calendar_sources for select to authenticated using ((select auth.uid())=user_id);
create policy calendar_events_read on public.levelupos_calendar_events for select to authenticated using ((select auth.uid())=user_id);
create policy calendar_events_insert on public.levelupos_calendar_events for insert to authenticated with check ((select auth.uid())=user_id and source_id is null);
create policy calendar_events_update on public.levelupos_calendar_events for update to authenticated using ((select auth.uid())=user_id and source_id is null) with check ((select auth.uid())=user_id and source_id is null);
create policy calendar_events_delete on public.levelupos_calendar_events for delete to authenticated using ((select auth.uid())=user_id and source_id is null);

-- One atomic snapshot refresh: a failed parse/fetch never deletes cached events.
create function public.levelupos_calendar_replace(p_owner uuid,p_source uuid,p_events jsonb) returns void
language plpgsql security invoker set search_path='' as $$
begin
 perform 1 from public.levelupos_calendar_sources where id=p_source and user_id=p_owner for update;
 if not found then raise exception 'Calendar source not found'; end if;
 if jsonb_array_length(p_events)>2000 then raise exception 'Calendar too large'; end if;
 insert into public.levelupos_calendar_events(user_id,source_id,external_key,title,starts_at,ends_at,all_day,busy,reminder_minutes)
 select p_owner,p_source,x.external_key,x.title,x.starts_at,x.ends_at,x.all_day,x.busy,case when x.all_day then array[]::integer[] else array[15] end
 from jsonb_to_recordset(p_events) as x(external_key text,title text,starts_at timestamptz,ends_at timestamptz,all_day boolean,busy boolean)
 on conflict(user_id,source_id,external_key) do update set title=excluded.title,starts_at=excluded.starts_at,ends_at=excluded.ends_at,all_day=excluded.all_day,busy=excluded.busy;
 delete from public.levelupos_calendar_events e where e.user_id=p_owner and e.source_id=p_source and not exists (select 1 from jsonb_array_elements(p_events) j where j->>'external_key'=e.external_key);
 update public.levelupos_calendar_sources set last_synced_at=now(),status='ready',next_sync_at=case when provider='import' then null else now()+interval '15 minutes' end where id=p_source and user_id=p_owner;
end $$;
revoke all on function public.levelupos_calendar_replace(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.levelupos_calendar_replace(uuid,uuid,jsonb) to service_role;

-- Atomic claim, shared by all cron instances; never send after the event starts.
create function public.levelupos_calendar_due() returns table(event_id uuid,user_id uuid,fire_at timestamptz,minutes integer,starts_at timestamptz)
language sql security invoker set search_path='' as $$
 with candidates as (
 select e.id,e.user_id,e.starts_at,e.starts_at - make_interval(mins=>m) as fire_at,m
 from public.levelupos_calendar_events e cross join lateral unnest(e.reminder_minutes) m
 where e.starts_at>=now() and e.starts_at<=now()+interval '1 day'
 and e.starts_at-make_interval(mins=>m) between now()-interval '5 minutes' and now()
 and not exists(select 1 from public.levelupos_calendar_deliveries d where d.event_id=e.id and d.fire_at=e.starts_at-make_interval(mins=>m))
 order by e.starts_at limit 100
 ), claimed as (
 insert into public.levelupos_calendar_deliveries(event_id,fire_at)
 select id,fire_at from candidates on conflict do nothing returning levelupos_calendar_deliveries.event_id,levelupos_calendar_deliveries.fire_at
 )
 select c.id,c.user_id,c.fire_at,c.m,c.starts_at from candidates c join claimed d on d.event_id=c.id and d.fire_at=c.fire_at;
$$;
revoke all on function public.levelupos_calendar_due() from public,anon,authenticated;
grant execute on function public.levelupos_calendar_due() to service_role;
