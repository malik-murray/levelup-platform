create table public.levelupos_workout_jobs (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 request_id uuid not null, request text not null check(char_length(request) between 10 and 2000),
 status text not null default 'queued' check(status in ('queued','running','failed','completed')),
 output text, error text, created_at timestamptz not null default now(), started_at timestamptz,
 unique(user_id,request_id)
);
create index on public.levelupos_workout_jobs(created_at);
create index on public.levelupos_workout_jobs(user_id,created_at desc);
alter table public.levelupos_workout_jobs enable row level security;
revoke all on public.levelupos_workout_jobs from public,anon,authenticated;
grant all on public.levelupos_workout_jobs to service_role;
grant select on public.levelupos_workout_jobs to authenticated;
create policy read_own_workouts on public.levelupos_workout_jobs for select to authenticated using(user_id=(select auth.uid()));

create function public.levelupos_submit_workout(owner_id uuid, nonce uuid, prompt text)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare j levelupos_workout_jobs; midnight timestamptz := date_trunc('day',now(),'UTC');
begin
 perform pg_advisory_xact_lock(68420719);
 select * into j from levelupos_workout_jobs where user_id=owner_id and request_id=nonce;
 if found then return jsonb_build_object('id',j.id,'status',j.status);end if;
 if exists(select 1 from levelupos_workout_jobs where user_id=owner_id and status in ('queued','running')) then
  return '{"error":"active"}'::jsonb;
 end if;
 if (select count(*) from levelupos_workout_jobs where created_at>=midnight)>=25 or
    (select count(*) from levelupos_workout_jobs where user_id=owner_id and created_at>=midnight)>=5 then
  return '{"error":"limit"}'::jsonb;
 end if;
 insert into levelupos_workout_jobs(user_id,request_id,request) values(owner_id,nonce,trim(prompt)) returning * into j;
 return jsonb_build_object('id',j.id,'status',j.status);
end;
$$;
create function public.levelupos_claim_workout() returns setof public.levelupos_workout_jobs
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 update levelupos_workout_jobs set status='failed',error='Worker interrupted. Review before resubmitting.'
 where (status='running' and started_at<now()-interval '5 minutes') or (status='queued' and created_at<now()-interval '30 minutes');
 return query update levelupos_workout_jobs set status='running',started_at=now() where id=(
  select id from levelupos_workout_jobs where status='queued' order by created_at limit 1 for update skip locked
 ) returning *;
end;
$$;
revoke all on function public.levelupos_submit_workout(uuid,uuid,text),public.levelupos_claim_workout() from public,anon,authenticated;
grant execute on function public.levelupos_submit_workout(uuid,uuid,text),public.levelupos_claim_workout() to service_role;
