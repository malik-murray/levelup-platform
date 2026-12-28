create table public.agent_inbox_state (
 user_id uuid primary key default auth.uid() references auth.users on delete cascade,
 seen text[] not null default '{}',
 muted text[] not null default '{}'
);
alter table public.agent_inbox_state enable row level security;
revoke all on public.agent_inbox_state from public,anon,authenticated;
grant select on public.agent_inbox_state to authenticated;
create policy read_own on public.agent_inbox_state for select to authenticated using ((select auth.uid())=user_id);

-- Serialize concurrent device updates on the account row. Never replace another device's reads.
create function public.change_agent_inbox(ids text[], agent text, silence boolean)
returns public.agent_inbox_state language plpgsql security definer set search_path='' as $$
declare result public.agent_inbox_state;
begin
 if auth.uid() is null or cardinality(ids)>100 or exists(select 1 from unnest(ids) i where length(i)>80 or i is null)
 or (agent is not null and (silence is null or agent not in ('finance','sales','career','funding','contracting','markets'))) then
 raise exception 'Invalid settings'; end if;
 insert into public.agent_inbox_state(user_id) values(auth.uid()) on conflict do nothing;
 update public.agent_inbox_state s set
 seen=array(select val from unnest(ids||s.seen) with ordinality a(val,pos) group by val order by min(pos) limit 500),
 muted=case when agent is null then muted when silence then array_append(array_remove(muted,agent),agent) else array_remove(muted,agent) end
 where user_id=auth.uid() returning * into result;
 return result;
end $$;
revoke all on function public.change_agent_inbox(text[],text,boolean) from public,anon;
grant execute on function public.change_agent_inbox(text[],text,boolean) to authenticated;

create table public.agent_push_devices(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users on delete cascade,
 endpoint text not null unique,
 subscription jsonb not null,
 tested_at timestamptz
);
create index agent_devices_owner on public.agent_push_devices(user_id);
create table public.agent_push_queue(
 device_id uuid references public.agent_push_devices on delete cascade,
 event_id text not null, scope text not null, attempts integer not null default 0,
 available_at timestamptz default now(), created_at timestamptz default now(),
 primary key(device_id,event_id)
);
alter table public.agent_push_devices enable row level security;
alter table public.agent_push_queue enable row level security;
revoke all on public.agent_push_devices,public.agent_push_queue from public,anon,authenticated;
grant select,insert,update,delete on public.agent_push_devices,public.agent_push_queue to service_role;
grant select on public.agent_inbox_state to service_role;

create function public.queue_agent_update() returns trigger language plpgsql security definer set search_path='' as $$
declare item jsonb; agent text:=tg_argv[0]; event_key text;
begin
 if not exists(select 1 from public.agent_push_devices where user_id=new.user_id) then return new; end if;
 item:=to_jsonb(new);
 if agent='reply' then
   if item->>'status' is distinct from 'answered' or item->>'answered_at' is null then return new; end if;
   if tg_op='UPDATE' and to_jsonb(old)->>'status'='answered' then return new; end if;
   agent:=item->>'scope'; event_key:=item->>'id';
 else
   if agent='career' and item->'items'->>'source' is distinct from 'levelup_otw_v1' then return new; end if;
   if agent='sales' and item->>'finished_at' is null then return new; end if;
   event_key:=agent||':'||coalesce(item->>'run_date',item->>'report_date');
 end if;
 insert into public.agent_push_queue(device_id,event_id,scope)
 select d.id,event_key,agent from public.agent_push_devices d
 left join public.agent_inbox_state s using(user_id)
 where d.user_id=new.user_id and not(agent=any(coalesce(s.muted,'{}'))) on conflict do nothing;
 return new;
exception when others then
 raise warning 'Agent notification skipped % %',tg_table_name,sqlstate;
 return new;
end $$;
revoke all on function public.queue_agent_update() from public,anon,authenticated;
create trigger notify_agent after insert or update on public.levelupos_agent_questions for each row execute function public.queue_agent_update('reply');
create trigger notify_agent after insert or update on public.levelupos_sales_research_runs for each row execute function public.queue_agent_update('sales');
create trigger notify_agent after insert or update on public.career_digests for each row execute function public.queue_agent_update('career');
create trigger notify_agent after insert or update on public.levelupos_funding_runs for each row execute function public.queue_agent_update('funding');
create trigger notify_agent after insert or update on public.levelupos_contract_runs for each row execute function public.queue_agent_update('contracting');
create trigger notify_agent after insert or update on public.levelupos_market_reports for each row execute function public.queue_agent_update('markets');
create trigger notify_agent after insert or update on public.levelupos_finance_reports for each row execute function public.queue_agent_update('finance');

create function public.claim_agent_push() returns table(device_id uuid,event_id text,scope text,subscription jsonb)
language plpgsql set search_path='' as $$
begin
 delete from public.agent_push_queue q where q.created_at<now()-interval '7 days';
 return query with batch as (
 select q.device_id,q.event_id,d.subscription,
 (q.scope=any(coalesce(s.muted,'{}')) or q.event_id=any(coalesce(s.seen,'{}'))) skip
 from public.agent_push_queue q join public.agent_push_devices d on d.id=q.device_id
 left join public.agent_inbox_state s on s.user_id=d.user_id
 where q.available_at<=now() and q.attempts<4 and q.created_at>now()-interval '24 hours'
 order by q.created_at limit 40 for update of q skip locked
 ), claimed as (
 update public.agent_push_queue q set attempts=q.attempts+1,
 available_at=case when b.skip then null else now()+interval '3 minutes' end
 from batch b where q.device_id=b.device_id and q.event_id=b.event_id
 returning q.device_id,q.event_id,q.scope,b.subscription,b.skip)
 select c.device_id,c.event_id,c.scope,c.subscription from claimed c where not c.skip;
end $$;
revoke all on function public.claim_agent_push() from public,anon,authenticated;
grant execute on function public.claim_agent_push() to service_role;
