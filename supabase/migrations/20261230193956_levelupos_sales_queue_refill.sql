-- Supplemental subscription-backed sales research. The original daily run is untouched.
create table public.levelupos_sales_refill_runs (
  user_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null,
  run_date date not null,
  created_at timestamptz not null default now(),
  reserve_before integer not null check(reserve_before>=0),
  target_count integer not null check(target_count between 1 and 60),
  candidate_count integer not null check(candidate_count between 0 and 1000),
  qualified_count integer not null check(qualified_count between 0 and 120),
  rejected_count integer not null check(rejected_count>=0),
  duplicate_count integer not null default 0 check(duplicate_count>=0),
  inserted_count integer not null default 0 check(inserted_count between 0 and 60),
  primary key(user_id,id),
  check(candidate_count=qualified_count+rejected_count)
);
alter table public.levelupos_sales_refill_runs enable row level security;
revoke all on public.levelupos_sales_refill_runs from public,anon,authenticated,service_role;
grant select on public.levelupos_sales_refill_runs to authenticated;
grant select,insert,update on public.levelupos_sales_refill_runs to service_role;
create policy "Owner reads refill runs" on public.levelupos_sales_refill_runs for select to authenticated using ((select auth.uid())=user_id);
create index on public.levelupos_sales_refill_runs(user_id,run_date);
alter table public.levelupos_sales_prospects add column research_refill_run_id uuid;
alter table public.levelupos_sales_prospects add constraint sales_refill_owner_run_fk foreign key(user_id,research_refill_run_id) references public.levelupos_sales_refill_runs(user_id,id) on delete restrict;
create index on public.levelupos_sales_prospects(user_id,research_refill_run_id);

-- Advisory lock serializes refill writes for one owner. No claim, paid call or send.
create function public.levelupos_sales_refill(p_user_id uuid,p_request_id uuid,p_rows jsonb,p_candidates integer,p_rejected integer)
returns jsonb language plpgsql security invoker set search_path='' as $fn$
declare
  day date := (now() at time zone 'America/New_York')::date;
  run public.levelupos_sales_refill_runs%rowtype;
  reserve int;
  target int;
  inserted int := 0;
  duplicates int := 0;
  affected int;
  item jsonb;
  mail text;
begin
  if p_user_id is null or p_request_id is null or jsonb_typeof(p_rows) is distinct from 'array' or
    jsonb_array_length(p_rows)>120 or p_candidates is null or p_rejected is null or p_candidates not between 0 and 1000 or
    p_rejected<0 or p_candidates<>p_rejected+jsonb_array_length(p_rows) then raise exception 'Invalid supplemental batch'; end if;
  perform pg_advisory_xact_lock(hashtextextended('levelupos_sales_refill:'||p_user_id::text,0));
  select * into run from public.levelupos_sales_refill_runs where user_id=p_user_id and id=p_request_id;
  if found then return to_jsonb(run)-'user_id'; end if;
  -- Main daily run must have finalized; prevents racing native/scheduled intake.
  if not exists(select 1 from public.levelupos_sales_research_runs where user_id=p_user_id and run_date=day and status in ('completed','partial','failed'))
  then return jsonb_build_object('skipped','daily_run_not_final'); end if;
  if (select count(*) from public.levelupos_sales_refill_runs where user_id=p_user_id and run_date=day)>=3
  then return jsonb_build_object('skipped','daily_refill_limit'); end if;
  select count(distinct lower(case when p.draft->>'channel'='email' then p.draft->>'destination' else p.research_evidence->'alternatives'->'email'->>'destination' end)) into reserve
  from public.levelupos_sales_prospects p where p.user_id=p_user_id and p.stage='new' and p.replied_at is null and jsonb_array_length(p.touches)=0
    and (p.draft->>'channel'='email' and coalesce(p.draft->>'destination','') ~ '^[^ @]+@[^ @]+\.[^ @]+$' and coalesce(p.draft->>'body','')<>'' 
      or coalesce(p.research_evidence->'alternatives'->'email'->>'destination','') ~ '^[^ @]+@[^ @]+\.[^ @]+$' and coalesce(p.suggestions->>'email_body','')<>'');
  if reserve>=40 then return jsonb_build_object('skipped','reserve_sufficient','reserve',reserve); end if;
  target:=60-reserve;
  insert into public.levelupos_sales_refill_runs(user_id,id,run_date,reserve_before,target_count,candidate_count,qualified_count,rejected_count)
  values(p_user_id,p_request_id,day,reserve,target,p_candidates,jsonb_array_length(p_rows),p_rejected);
  for item in select value from jsonb_array_elements(p_rows) loop
    exit when inserted>=target;
    mail:=lower(trim(coalesce(item->'draft'->>'destination','')));
    if jsonb_typeof(item->'research_evidence') is distinct from 'object' or 
      item->'research_evidence'->'opportunity'->>'version' is distinct from '2' or
      coalesce(item->'research_evidence'->>'score','') !~ '^(5|6|7|8|9|10)$' or
      coalesce(item->>'research_domain','')='' or item->'draft'->>'channel' is distinct from 'email' or
      mail !~ '^[^ @]+@[^ @]+\.[^ @]+$' or lower(trim(coalesce(item->>'recipient','')))<>mail or
      item->'research_evidence'->'contact'->>'channel' is distinct from 'email' or
      lower(trim(coalesce(item->'research_evidence'->'contact'->>'destination','')))<>mail or
      coalesce(item->'research_evidence'->'contact'->>'url','') not like 'https://%' or
      coalesce(item->'draft'->>'subject','')='' or coalesce(item->'draft'->>'body','')='' or
      item->>'suggested_channel' is distinct from 'email' then raise exception 'Invalid supplemental prospect evidence'; end if;
    if exists(select 1 from public.levelupos_sales_prospects p where p.user_id=p_user_id and (
        mail in (lower(trim(coalesce(p.recipient,''))),lower(trim(coalesce(p.draft->>'destination',''))),
          lower(trim(coalesce(p.research_evidence->'contact'->>'destination',''))),lower(trim(coalesce(p.research_evidence->'alternatives'->'email'->>'destination',''))))
        or exists(select 1 from jsonb_array_elements(p.touches) t where lower(trim(coalesce(t->>'destination','')))=mail)
      )) then duplicates:=duplicates+1; continue; end if;
    insert into public.levelupos_sales_prospects(user_id,firm_key,source_id,title,rank,fit,outlook,reason,blocker,source,recipient,suggested_channel,suggestions,draft,research_domain,research_evidence,research_refill_run_id)
    select p_user_id,i.firm_key,i.source_id,i.title,inserted+1,i.fit,i.outlook,i.reason,i.blocker,i.source,i.recipient,i.suggested_channel,i.suggestions,i.draft,i.research_domain,i.research_evidence,p_request_id
    from jsonb_to_record(item) as i(firm_key text,source_id text,title text,fit text,outlook text,reason text,blocker text,source text,recipient text,suggested_channel text,suggestions jsonb,draft jsonb,research_domain text,research_evidence jsonb)
    on conflict do nothing;
    get diagnostics affected=row_count;
    if affected=0 then duplicates:=duplicates+1; else inserted:=inserted+affected; end if;
  end loop;
  update public.levelupos_sales_refill_runs set inserted_count=inserted,duplicate_count=duplicates where user_id=p_user_id and id=p_request_id returning * into run;
  return to_jsonb(run)-'user_id';
end;
$fn$;
revoke all on function public.levelupos_sales_refill(uuid,uuid,jsonb,integer,integer) from public,anon,authenticated,service_role;
grant execute on function public.levelupos_sales_refill(uuid,uuid,jsonb,integer,integer) to service_role;
