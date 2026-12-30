-- Cost oversight is owner-scoped; reporting/alerts never make a model call.
alter table public.levelupos_agent_usage drop constraint levelupos_agent_usage_agent_check;
alter table public.levelupos_agent_usage add constraint levelupos_agent_usage_agent_check
 check(agent in ('chief','sales','career','finance','funding','contracting','markets','workout','manager','fitness','news','emotions'));
-- Historical manager rows used the workout agent key. Keep one event, never double count.
delete from public.levelupos_agent_usage w using public.levelupos_agent_usage m
 where w.agent='workout' and w.event_key like 'manager:%' and m.agent='manager'
 and m.user_id=w.user_id and m.event_key=w.event_key;
update public.levelupos_agent_usage set agent='manager' where agent='workout' and event_key like 'manager:%';

create table public.levelupos_cost_settings (
 user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
 daily_report boolean not null default true,
 alerts boolean not null default true,
 alert_above_usd numeric(12,6) not null default 0 check(alert_above_usd between 0 and 1000),
 block_paid boolean not null default false,
 created_at timestamptz not null default now()
);
alter table public.levelupos_cost_settings enable row level security;
revoke all on public.levelupos_cost_settings from public,anon,authenticated;
grant select,insert,update on public.levelupos_cost_settings to authenticated;
grant all on public.levelupos_cost_settings to service_role;
create policy own_cost_settings on public.levelupos_cost_settings for all to authenticated
 using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);

create table public.levelupos_cost_events (
 user_id uuid not null references auth.users(id) on delete cascade,
 event_id text not null check(length(event_id)<=160),
 day date not null,
 kind text not null check(kind in ('daily','unexpected','unmetered','sync_failure','payment')),
 agent text,
 details jsonb not null default '{}',
 created_at timestamptz not null default now(),
 primary key(user_id,event_id)
);
create index cost_events_owner_day on public.levelupos_cost_events(user_id,day desc);
alter table public.levelupos_cost_events enable row level security;
revoke all on public.levelupos_cost_events from public,anon,authenticated;
grant select on public.levelupos_cost_events to authenticated;
grant all on public.levelupos_cost_events to service_role;
create policy own_cost_events on public.levelupos_cost_events for select to authenticated using((select auth.uid())=user_id);

-- Optional invoice reconciliation: manually verified totals, not fabricated provider billing.
create table public.levelupos_provider_costs (
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 month date not null check(extract(day from month)=1),
 provider text not null check(provider in ('openai','chatgpt','railway','vercel','supabase','squarespace','n8n','github','google','other')),
 confirmed_usd numeric(14,4) not null check(confirmed_usd>=0),
 source_note text not null default '' check(length(source_note)<=220),
 updated_at timestamptz not null default now(),
 primary key(user_id,month,provider)
);
alter table public.levelupos_provider_costs enable row level security;
revoke all on public.levelupos_provider_costs from public,anon,authenticated;
grant select,insert,update,delete on public.levelupos_provider_costs to authenticated;
grant all on public.levelupos_provider_costs to service_role;
create policy own_provider_costs on public.levelupos_provider_costs for all to authenticated
 using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);

-- Reuse the established durable push queue; an inbox event survives absent push devices.
create function public.levelupos_queue_cost_push() returns trigger language plpgsql security invoker
 set search_path=public,pg_temp as $$
begin
 -- Isolated preview may not install push tables; persist the inbox row regardless.
 if to_regclass('public.agent_push_queue') is null or to_regclass('public.agent_push_devices') is null then return new; end if;
 insert into public.agent_push_queue(device_id,event_id,scope)
 select id,new.event_id,'cost' from public.agent_push_devices where user_id=new.user_id
 on conflict do nothing;
 return new;
end $$;
revoke all on function public.levelupos_queue_cost_push() from public,anon,authenticated;
grant execute on function public.levelupos_queue_cost_push() to service_role;
create trigger queue_cost_push after insert on public.levelupos_cost_events
 for each row execute function public.levelupos_queue_cost_push();

-- Alert once per agent per Eastern day upon the first over-budget cost or unpriced call.
-- Externally delivered ChatGPT reports do not imply a provider API charge.
create function public.levelupos_usage_alert() returns trigger language plpgsql security invoker
 set search_path=public,pg_temp as $$
declare cfg public.levelupos_cost_settings; total numeric; kind_name text; today date;
begin
 if new.model like 'External %' then return new; end if;
 today := (now() at time zone 'America/New_York')::date;
 if new.day < today-1 or new.day > today then return new; end if;
 select * into cfg from public.levelupos_cost_settings where user_id=new.user_id and alerts;
 if not found then return new; end if;
 select coalesce(sum(estimated_usd),0) into total from public.levelupos_agent_usage
 where user_id=new.user_id and day=new.day and model not like 'External %';
 if new.estimated_usd is null then kind_name:='unmetered';
 elsif new.estimated_usd>0 and total>cfg.alert_above_usd then kind_name:='unexpected';
 else return new;
 end if;
 insert into public.levelupos_cost_events(user_id,event_id,day,kind,agent,details)
 values(new.user_id,'cost:'||kind_name||':'||new.day||':'||new.agent,new.day,kind_name,new.agent,
 jsonb_build_object('model',new.model,'event_estimated_usd',new.estimated_usd,'day_estimated_usd',total,
 'alert_above_usd',cfg.alert_above_usd))
 on conflict do nothing;
 return new;
end $$;
revoke all on function public.levelupos_usage_alert() from public,anon,authenticated;
grant execute on function public.levelupos_usage_alert() to service_role;
create trigger notify_cost_usage after insert on public.levelupos_agent_usage
 for each row execute function public.levelupos_usage_alert();

create function public.levelupos_cost_daily() returns integer language plpgsql security invoker
 set search_path=public,pg_temp as $$
declare local_now timestamp := now() at time zone 'America/New_York'; day_key date := local_now::date; inserted integer;
begin
 -- The existing minute cron supplies retries and DST-safe local time.
 if extract(hour from local_now)<21 then return 0; end if;
 if not exists(select 1 from public.levelupos_cost_settings s where s.daily_report and not exists(select 1 from public.levelupos_cost_events e where e.user_id=s.user_id and e.event_id='cost:daily:'||day_key)) then return 0; end if;
 if to_regprocedure('public.levelupos_collect_deliveries()') is not null then perform public.levelupos_collect_deliveries(); end if;
 insert into public.levelupos_cost_events(user_id,event_id,day,kind,details)
 select s.user_id,'cost:daily:'||day_key,day_key,'daily',
 jsonb_build_object('estimated_usd',d.estimated_usd,'priced_calls',d.priced_calls,
 'provider_calls',d.provider_calls,'unpriced_calls',d.provider_calls-d.priced_calls,
 'external_deliveries',d.external_deliveries,'input_tokens',d.input_tokens,'output_tokens',d.output_tokens,
 'month_estimated_usd',m.estimated_usd,'cutoff_at',now())
 from public.levelupos_cost_settings s
 cross join lateral (
   select sum(estimated_usd) filter(where model not like 'External %') estimated_usd,
   count(*) filter(where model not like 'External %' and estimated_usd is not null) priced_calls,
   count(*) filter(where model not like 'External %') provider_calls,
   count(*) filter(where model like 'External %') external_deliveries,
   sum(input_tokens) filter(where model not like 'External %') input_tokens,
   sum(output_tokens) filter(where model not like 'External %') output_tokens
   from public.levelupos_agent_usage u where u.user_id=s.user_id and u.day=day_key
 ) d
 cross join lateral (
   select sum(estimated_usd) estimated_usd from public.levelupos_agent_usage u
   where u.user_id=s.user_id and day between date_trunc('month',day_key)::date and day_key
   and model not like 'External %'
 ) m
 where s.daily_report and not exists(select 1 from public.levelupos_cost_events e where e.user_id=s.user_id and e.event_id='cost:daily:'||day_key)
 on conflict do nothing;
 get diagnostics inserted=row_count;
 return inserted;
end $$;
revoke all on function public.levelupos_cost_daily() from public,anon,authenticated;
grant execute on function public.levelupos_cost_daily() to service_role;

-- Look for newly posted identifiable software/provider expenses using the existing financial ledger.
-- The app ledger stores outflows as negative amounts. No raw transaction notes or bank data in alerts.
create function public.levelupos_cost_check_charges() returns integer language plpgsql security invoker
 set search_path=public,pg_temp as $$
declare inserted integer; today date := (now() at time zone 'America/New_York')::date;
begin
 if to_regclass('public.transactions') is null then return 0; end if;
 insert into public.levelupos_cost_events(user_id,event_id,day,kind,agent,details)
 select t.user_id,'cost:payment:'||t.id,t.date,'payment',null,
 jsonb_build_object('merchant',left(coalesce(t.name,t.person,'Software service'),120),'posted_usd',-t.amount)
 from public.transactions t join public.levelupos_cost_settings s on s.user_id=t.user_id
 where s.alerts and t.date between today-1 and today and t.created_at>=s.created_at
 and t.amount<0 and not coalesce(t.is_transfer,false) and t.transfer_group_id is null
 and not coalesce(t.pending,false) and t.removed_at is null and coalesce(t.iso_currency_code,'USD')='USD'
 and lower(coalesce(t.name,'')||' '||coalesce(t.person,'')) ~ '(openai|open ai|chatgpt|railway|vercel|supabase|squarespace|n8n|github|google workspace|leonardo ai)'
 on conflict do nothing;
 get diagnostics inserted=row_count;
 return inserted;
end $$;
revoke all on function public.levelupos_cost_check_charges() from public,anon,authenticated;
grant execute on function public.levelupos_cost_check_charges() to service_role;

-- Aggregate-only bridge for the connected ChatGPT Finances daily report.
-- No bank account IDs, raw transactions, credentials or payment instruments.
create table public.levelupos_cost_finance_snapshots (
 user_id uuid not null references auth.users(id) on delete cascade,
 report_date date not null,
 coverage text not null check(length(coverage)<=1000),
 services jsonb not null check(jsonb_typeof(services)='array' and jsonb_array_length(services)<=100 and octet_length(services::text)<=40000),
 created_at timestamptz not null default now(),
 primary key(user_id,report_date)
);
alter table public.levelupos_cost_finance_snapshots enable row level security;
revoke all on public.levelupos_cost_finance_snapshots from public,anon,authenticated;
grant select on public.levelupos_cost_finance_snapshots to authenticated;
grant all on public.levelupos_cost_finance_snapshots to service_role;
create policy own_finance_cost_snapshot on public.levelupos_cost_finance_snapshots for select to authenticated using((select auth.uid())=user_id);

-- Poll Railway only after a submitted job, or once at evening reconciliation;
-- incessant polling could keep a usage-billed host awake and increase spend.
create table public.levelupos_cost_railway_watch (
 user_id uuid primary key references auth.users(id) on delete cascade,
 watch_until timestamptz,
 checked_day date
);
alter table public.levelupos_cost_railway_watch enable row level security;
revoke all on public.levelupos_cost_railway_watch from public,anon,authenticated;
grant all on public.levelupos_cost_railway_watch to service_role;
