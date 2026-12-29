-- Only the service role writes measured events and daily summaries.
create table public.levelupos_agent_usage (
 user_id uuid not null references auth.users(id) on delete cascade,
 agent text not null check(agent in ('chief','sales','career','finance','funding','contracting','markets','workout')),
 event_key text not null, day date not null, model text not null,
 input_tokens bigint check(input_tokens>=0), output_tokens bigint check(output_tokens>=0),
 search_calls integer check(search_calls>=0), estimated_usd numeric check(estimated_usd>=0),
 primary key(user_id,agent,event_key)
);
create index on public.levelupos_agent_usage(user_id,day);
create table public.levelupos_agent_progress (
 user_id uuid not null references auth.users(id) on delete cascade,
 day date not null, agent text not null, activity int not null, results int not null,
 answers int not null, pending int not null, boost int not null check(boost between 0 and 6),
 primary key(user_id,day,agent)
);
alter table public.levelupos_agent_usage enable row level security;
alter table public.levelupos_agent_progress enable row level security;
revoke all on public.levelupos_agent_usage,public.levelupos_agent_progress from public,anon,authenticated;
grant select on public.levelupos_agent_usage,public.levelupos_agent_progress to authenticated;
grant all on public.levelupos_agent_usage,public.levelupos_agent_progress to service_role;
create policy own_usage on public.levelupos_agent_usage for select to authenticated using (user_id=(select auth.uid()));
create policy own_progress on public.levelupos_agent_progress for select to authenticated using (user_id=(select auth.uid()));

-- Some isolated previews have only a subset of the production feeds.
create function public.levelupos_progress_facts() returns table(uid uuid,agent text,n bigint,r bigint)
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 if to_regclass('public.levelupos_chief_tasks') is not null then
  return query select user_id,'chief',count(*),count(*) filter(where completed) from levelupos_chief_tasks group by user_id;
 end if;
 if to_regclass('public.levelupos_sales_prospects') is not null then
  return query select user_id,'sales',count(*),count(replied_at) from levelupos_sales_prospects group by user_id;
 end if;
 if to_regclass('public.levelupos_career_applications') is not null then
  return query select user_id,'career',count(applied_on),count(interview_on) from levelupos_career_applications group by user_id;
 end if;
 if to_regclass('public.levelupos_funding_opportunities') is not null then
  return query select user_id,'funding',count(*),count(*) filter(where review_status='saved') from levelupos_funding_opportunities group by user_id;
 end if;
 if to_regclass('public.levelupos_contract_opportunities') is not null then
  return query select user_id,'contracting',count(*),count(*) filter(where review_status='saved') from levelupos_contract_opportunities group by user_id;
 end if;
 if to_regclass('public.levelupos_finance_reports') is not null then
  return query select user_id,'finance',count(*),count(*) filter(where status='complete') from levelupos_finance_reports group by user_id;
 end if;
 if to_regclass('public.levelupos_market_reports') is not null then
  return query select user_id,'markets',count(*),count(*) filter(where status='complete') from levelupos_market_reports group by user_id;
 end if;
end;
$$;
revoke all on function public.levelupos_progress_facts() from public,anon,authenticated;
grant execute on function public.levelupos_progress_facts() to service_role;

create function public.levelupos_daily_progress() returns void language sql security invoker set search_path=public,pg_temp as $$
with clock as (select (now() at time zone 'America/New_York')::date d),
facts as (select * from levelupos_progress_facts()), q as (
 select user_id uid,scope agent,count(*) filter(where status='answered' and answered_at>=now()-interval '7 days') answers,
 count(*) filter(where status='pending') pending from levelupos_agent_questions group by user_id,scope
), daily as (
 select uid,agent,d,coalesce(n,0) n,coalesce(r,0) r,coalesce(answers,0) a,coalesce(pending,0) p
 from facts full join q using(uid,agent) cross join clock
)
insert into levelupos_agent_progress(user_id,day,agent,activity,results,answers,pending,boost)
select uid,d,cur.agent,n,r,a,p,
 least(6,least(2,p)+least(2,a)+case when prev.day is null then 0 when r>prev.results then 2 when n>prev.activity then 1 else 0 end)
from daily cur left join lateral (
 select day,activity,results from levelupos_agent_progress where user_id=uid and agent=cur.agent and day<d and day>=d-7 order by day desc limit 1
) prev on true
on conflict(user_id,day,agent) do update set activity=excluded.activity,results=excluded.results,answers=excluded.answers,pending=excluded.pending,boost=excluded.boost;
$$;
revoke all on function public.levelupos_daily_progress() from public,anon,authenticated;
grant execute on function public.levelupos_daily_progress() to service_role;
