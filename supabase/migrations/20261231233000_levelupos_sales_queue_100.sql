-- Raise unused draft inventory to 100 email-ready and 100 LinkedIn-ready.
-- Additive: daily claim uniqueness, V2 qualification, approval gates and existing
-- prospect rows stay unchanged. Apply on isolated preview first. Do not replay
-- 20261230193956_levelupos_sales_queue_refill.sql.
alter table public.levelupos_sales_refill_runs
  add column if not exists linkedin_reserve_before integer not null default 0 check (linkedin_reserve_before >= 0);

do $drop$
declare r record;
begin
  for r in
    select conname, pg_get_constraintdef(oid) as def
    from pg_constraint
    where conrelid = 'public.levelupos_sales_refill_runs'::regclass and contype = 'c'
  loop
    if r.def like '%target_count%' or r.def like '%inserted_count%' then
      execute format('alter table public.levelupos_sales_refill_runs drop constraint %I', r.conname);
    end if;
  end loop;
end;
$drop$;

alter table public.levelupos_sales_refill_runs
  add constraint levelupos_sales_refill_runs_target_count_check check (target_count between 1 and 100),
  add constraint levelupos_sales_refill_runs_inserted_count_check check (inserted_count between 0 and 100);

-- Queue-only validators mirror sales-queue.ts. No changes to V2 research qualification.
create or replace function public.levelupos_sales_ready_email(p_value text)
returns boolean language sql immutable set search_path = '' as $fn$
  select coalesce(length(p_value) <= 254 and strpos(p_value, '..') = 0
    and p_value collate "C" ~* '^[a-z0-9.!#$%&''*+/=?^_\x60{|}~-]+@[a-z0-9.-]+\.[a-z]{2,63}$', false);
$fn$;

-- ECMAScript String.trim whitespace, including NBSP and BOM.
create or replace function public.levelupos_sales_body_present(p_value text)
returns boolean language sql immutable set search_path = '' as $fn$
  select btrim(coalesce(p_value,''), U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') <> '';
$fn$;

create or replace function public.levelupos_sales_linkedin_destination(p_draft jsonb, p_evidence jsonb)
returns text language sql immutable set search_path = '' as $fn$
  select dest from (
    select 1 as precedence, p_draft->>'destination' as dest,
      coalesce(p_evidence->'contact'->>'url','') as source
    where p_draft->>'channel' = 'linkedin'
    union all
    select 2, p_evidence->'contact'->>'destination', coalesce(p_evidence->'contact'->>'url','')
    where p_evidence->'contact'->>'channel' = 'linkedin'
    union all
    select 3, p_evidence->'alternatives'->'linkedin'->>'destination', coalesce(p_evidence->'alternatives'->'linkedin'->>'source','')
  ) s
  where length(dest) <= 260 and dest collate "C" ~* '^https://([a-z0-9-]+\.)*linkedin\.com/(in|company)/[a-z0-9_%-][a-z0-9_.%-]*/?([?#][!-~]*)?$'
    and source like 'https://%'
  order by precedence limit 1;
$fn$;

create or replace function public.levelupos_sales_email_ready_reserve(p_user_id uuid)
returns integer language sql stable set search_path = '' as $fn$
  select count(distinct lower(case
    when p.draft->>'channel' = 'email' and public.levelupos_sales_ready_email(p.draft->>'destination')
      and public.levelupos_sales_body_present(p.draft->>'body')
    then p.draft->>'destination'
    when public.levelupos_sales_ready_email(p.research_evidence->'alternatives'->'email'->>'destination')
      and public.levelupos_sales_body_present(p.suggestions->>'email_body')
    then p.research_evidence->'alternatives'->'email'->>'destination' end))::integer
  from public.levelupos_sales_prospects p
  where p.user_id = p_user_id and p.stage = 'new' and p.replied_at is null and jsonb_array_length(p.touches) = 0;
$fn$;

create or replace function public.levelupos_sales_linkedin_ready_reserve(p_user_id uuid)
returns integer language sql stable set search_path = '' as $fn$
  select count(distinct lower(public.levelupos_sales_linkedin_destination(p.draft, p.research_evidence)))::integer
  from public.levelupos_sales_prospects p
  where p.user_id = p_user_id and p.stage = 'new' and p.replied_at is null and jsonb_array_length(p.touches) = 0
    and public.levelupos_sales_body_present(coalesce(nullif(case when p.draft->>'channel'='linkedin' then p.draft->>'body' end,''), p.suggestions->>'linkedin_body',''));
$fn$;

revoke all on function public.levelupos_sales_ready_email(text), public.levelupos_sales_body_present(text), public.levelupos_sales_linkedin_destination(jsonb,jsonb), public.levelupos_sales_email_ready_reserve(uuid), public.levelupos_sales_linkedin_ready_reserve(uuid) from public, anon, authenticated, service_role;
grant execute on function public.levelupos_sales_ready_email(text), public.levelupos_sales_body_present(text), public.levelupos_sales_linkedin_destination(jsonb,jsonb), public.levelupos_sales_email_ready_reserve(uuid), public.levelupos_sales_linkedin_ready_reserve(uuid) to service_role;

create or replace function public.levelupos_sales_refill(p_user_id uuid, p_request_id uuid, p_rows jsonb, p_candidates integer, p_rejected integer)
returns jsonb language plpgsql security invoker set search_path = '' as $fn$
declare
  day date := (now() at time zone 'America/New_York')::date;
  run public.levelupos_sales_refill_runs%rowtype;
  reserve int;
  linkedin_reserve int;
  target int;
  inserted int := 0;
  duplicates int := 0;
  affected int;
  item jsonb;
  mail text;
begin
  if p_user_id is null or p_request_id is null or jsonb_typeof(p_rows) is distinct from 'array' or
    jsonb_array_length(p_rows) > 120 or p_candidates is null or p_rejected is null or p_candidates not between 0 and 1000 or
    p_rejected < 0 or p_candidates <> p_rejected + jsonb_array_length(p_rows) then raise exception 'Invalid supplemental batch'; end if;
  perform pg_advisory_xact_lock(hashtextextended('levelupos_sales_refill:' || p_user_id::text, 0));
  select * into run from public.levelupos_sales_refill_runs where user_id = p_user_id and id = p_request_id;
  if found then return to_jsonb(run) - 'user_id'; end if;
  -- Main daily run must have finalized; prevents racing native/scheduled intake.
  if not exists (select 1 from public.levelupos_sales_research_runs where user_id = p_user_id and run_date = day and status in ('completed', 'partial', 'failed'))
  then return jsonb_build_object('skipped', 'daily_run_not_final'); end if;
  if (select count(*) from public.levelupos_sales_refill_runs where user_id = p_user_id and run_date = day) >= 3
  then return jsonb_build_object('skipped', 'daily_refill_limit'); end if;
  reserve := public.levelupos_sales_email_ready_reserve(p_user_id);
  linkedin_reserve := public.levelupos_sales_linkedin_ready_reserve(p_user_id);
  if reserve >= 100 and linkedin_reserve >= 100 then
    return jsonb_build_object('skipped', 'reserve_sufficient', 'reserve', reserve, 'email_reserve', reserve, 'linkedin_reserve', linkedin_reserve);
  end if;
  target := least(100, greatest(100 - reserve, 100 - linkedin_reserve));
  insert into public.levelupos_sales_refill_runs(user_id, id, run_date, reserve_before, linkedin_reserve_before, target_count, candidate_count, qualified_count, rejected_count)
  values (p_user_id, p_request_id, day, reserve, linkedin_reserve, target, p_candidates, jsonb_array_length(p_rows), p_rejected);
  for item in
    select value from jsonb_array_elements(p_rows) as t(value)
    order by case
      when linkedin_reserve < 100 and public.levelupos_sales_linkedin_destination(value->'draft', value->'research_evidence') is not null
        and public.levelupos_sales_body_present(coalesce(nullif(case when value->'draft'->>'channel'='linkedin' then value->'draft'->>'body' end,''),value->'suggestions'->>'linkedin_body','')) then 0
      else 1 end
  loop
    exit when inserted >= target;
    mail := lower(trim(coalesce(item->'draft'->>'destination', '')));
    if jsonb_typeof(item->'research_evidence') is distinct from 'object' or
      item->'research_evidence'->'opportunity'->>'version' is distinct from '2' or
      coalesce(item->'research_evidence'->>'score', '') !~ '^(5|6|7|8|9|10)$' or
      coalesce(item->>'research_domain', '') = '' or item->'draft'->>'channel' is distinct from 'email' or
      mail !~ '^[^ @]+@[^ @]+\.[^ @]+$' or lower(trim(coalesce(item->>'recipient', ''))) <> mail or
      item->'research_evidence'->'contact'->>'channel' is distinct from 'email' or
      lower(trim(coalesce(item->'research_evidence'->'contact'->>'destination', ''))) <> mail or
      coalesce(item->'research_evidence'->'contact'->>'url', '') not like 'https://%' or
      coalesce(item->'draft'->>'subject', '') = '' or coalesce(item->'draft'->>'body', '') = '' or
      item->>'suggested_channel' is distinct from 'email' then raise exception 'Invalid supplemental prospect evidence'; end if;
    if exists (select 1 from public.levelupos_sales_prospects p where p.user_id = p_user_id and (
        mail in (lower(trim(coalesce(p.recipient, ''))), lower(trim(coalesce(p.draft->>'destination', ''))),
          lower(trim(coalesce(p.research_evidence->'contact'->>'destination', ''))), lower(trim(coalesce(p.research_evidence->'alternatives'->'email'->>'destination', ''))))
        or exists (select 1 from jsonb_array_elements(p.touches) t where lower(trim(coalesce(t->>'destination', ''))) = mail)
      )) then duplicates := duplicates + 1; continue; end if;
    insert into public.levelupos_sales_prospects(user_id, firm_key, source_id, title, rank, fit, outlook, reason, blocker, source, recipient, suggested_channel, suggestions, draft, research_domain, research_evidence, research_refill_run_id)
    select p_user_id, i.firm_key, i.source_id, i.title, inserted + 1, i.fit, i.outlook, i.reason, i.blocker, i.source, i.recipient, i.suggested_channel, i.suggestions, i.draft, i.research_domain, i.research_evidence, p_request_id
    from jsonb_to_record(item) as i(firm_key text, source_id text, title text, fit text, outlook text, reason text, blocker text, source text, recipient text, suggested_channel text, suggestions jsonb, draft jsonb, research_domain text, research_evidence jsonb)
    on conflict do nothing;
    get diagnostics affected = row_count;
    if affected = 0 then duplicates := duplicates + 1; else inserted := inserted + affected; end if;
  end loop;
  update public.levelupos_sales_refill_runs set inserted_count = inserted, duplicate_count = duplicates where user_id = p_user_id and id = p_request_id returning * into run;
  return to_jsonb(run) - 'user_id';
end;
$fn$;
revoke all on function public.levelupos_sales_refill(uuid, uuid, jsonb, integer, integer) from public, anon, authenticated, service_role;
grant execute on function public.levelupos_sales_refill(uuid, uuid, jsonb, integer, integer) to service_role;
