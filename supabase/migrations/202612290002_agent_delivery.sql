-- Measure actual external report deliveries separately from provider calls.
-- Never infer token counts or billable amounts from report length.
create function public.levelupos_collect_deliveries() returns void language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  src record;
  cutoff date := (now() at time zone 'America/New_York')::date - 30;
begin
  for src in select * from (values
    ('levelupos_sales_research_runs','sales','run_date','mode = ''external'''),
    ('levelupos_finance_reports','finance','report_date','true'),
    ('levelupos_market_reports','markets','report_date','true'),
    ('levelupos_funding_runs','funding','run_date','true'),
    ('levelupos_contract_runs','contracting','run_date','true'),
    ('career_digests','career','run_date','items->>''source'' = ''levelup_otw_v1''')
  ) s(tab,scope,dt,condition_sql) loop
    if to_regclass('public.'||src.tab) is null then continue; end if;
    execute format('insert into levelupos_agent_usage(user_id,agent,event_key,day,model)
      select distinct user_id,$1,''report:''||%1$I::date,%1$I::date,''External report''
      from public.%2$I where user_id is not null and %1$I::date >= $2 and %3$s
      on conflict do nothing',src.dt,src.tab,src.condition_sql) using src.scope,cutoff;
  end loop;
  insert into levelupos_agent_usage(user_id,agent,event_key,day,model)
    select user_id,scope,'answer:'||id,(answered_at at time zone 'America/New_York')::date,'External answer'
    from levelupos_agent_questions where status='answered' and answered_at>=cutoff
    and scope in ('sales','career','finance','funding','contracting','markets') on conflict do nothing;
end;
$$;
revoke all on function public.levelupos_collect_deliveries() from public,anon,authenticated;
grant execute on function public.levelupos_collect_deliveries() to service_role;
create function public.levelupos_training_summary() returns table(uid uuid,agent text,n bigint,r bigint)
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 if to_regclass('public.fitness_workout_sessions') is not null then
  return query select user_id,'workout',count(*),count(*) filter(where status='completed')
   from fitness_workout_sessions where started_at>=now()-interval '30 days' and user_id is not null group by user_id;
 end if;
end;
$$;
revoke all on function public.levelupos_training_summary() from public,anon,authenticated;
grant execute on function public.levelupos_training_summary() to service_role;

create or replace function public.levelupos_daily_progress() returns void language sql security invoker set search_path=public,pg_temp as $$
select levelupos_collect_deliveries();
with clock as (select (now() at time zone 'America/New_York')::date d),
facts as (select * from levelupos_progress_facts() union all select * from levelupos_training_summary()), q as (
 select user_id uid,scope agent,count(*) filter(where status='answered' and answered_at>=now()-interval '7 days') answers,
 count(*) filter(where status='pending') pending from levelupos_agent_questions group by user_id,scope
), deliveries as (
 select distinct user_id uid,agent
 from levelupos_agent_usage cross join clock where day between d-29 and d
), active_users as (
 select uid from facts union select uid from q union select uid from deliveries
), roster as (
 select uid,agent from active_users cross join unnest(array['sales','career','finance','markets','contracting','funding','chief','workout']) as agent
 where uid is not null
), daily as (
 select uid,agent,d,coalesce(n,0) n,coalesce(r,0) r,coalesce(answers,0) a,coalesce(pending,0) p
 from roster left join facts using(uid,agent) left join q using(uid,agent) cross join clock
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
