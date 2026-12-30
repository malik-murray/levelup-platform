-- Run only in the isolated preview project. Synthetic rows, no outbound calls.
begin;
insert into auth.users(id,email,aud,role) values
('00000000-0000-4000-8000-000000006101','shared-template-a@example.test','authenticated','authenticated'),
('00000000-0000-4000-8000-000000006102','shared-template-b@example.test','authenticated','authenticated');
set local role service_role;
do $$
declare
  a uuid:='00000000-0000-4000-8000-000000006101';
  b uuid:='00000000-0000-4000-8000-000000006102';
  old text:='Hi Jane,'||E'\n\n'||'Your fictional intake work is listed.'||E'\n\n'||'A sample workflow could reduce callbacks.'||E'\n\n'||'I built systems for hundreds managing billions and increased throughput by 53%.'||E'\n\n'||'Would your intake manager have 15 minutes next week?'||E'\n\n'||'Malik Murray'||E'\n'||'Founder | Level Up Solutions'||E'\n\n'||'If you prefer no further emails, reply no thanks.'||E'\n'||'Fixture mailing address';
  t jsonb:=jsonb_build_object('proof','Updated fictional credibility paragraph','offer','No Charge and no ongoing commitment.','cta','Would a 15-minute call work?','signature','Malik Murray'||E'\n'||'Founder | Level Up Solutions','optout','To opt out, reply no thanks.','use_shared_cta',false);
  result jsonb; before_approved jsonb; before_other jsonb; before_phone jsonb; before_sent jsonb; parsed jsonb; id1 uuid;
  prospect_id uuid; run_id uuid;
begin
  parsed:=public.levelupos_sales_split_email(old,null,true);
  if parsed is null or parsed->>'proof' not like '%53%' or parsed->>'suffix'<>E'\nFixture mailing address' then raise exception 'Extraction failed: %',parsed; end if;
  -- Active email, alternative channel, approved, previously contacted,
  -- malformed draft, another owner, and an uncertain delivery.
  insert into public.levelupos_sales_prospects(user_id,firm_key,source_id,title,rank,fit,outlook,reason,blocker,source,suggestions,draft,stage,approved_at,touches,notes)
  select owner, label,label,label,1,'5/10','Unknown','Fixture','Confirm','https://example.com',
    jsonb_build_object('email_subject','Specific subject','email_body',case when label='malformed' then 'Unknown unstructured message' else old end,'linkedin_body','LinkedIn personal'),
    case when label='phone' then jsonb_build_object('channel','phone','destination','5550100','subject','','body','Phone draft')
      else jsonb_build_object('channel','email','destination','test@example.com','subject','Specific subject','body',case when label='malformed' then 'Unknown unstructured message' else old end) end,
    case when label='contacted' then 'contacted' else 'new' end,case when label='approved' then now() else null end,
    case when label='contacted' then '[{"at":"2026-01-01","channel":"email"}]'::jsonb else '[]'::jsonb end,'Keep notes'
  from (values(a,'email'),(a,'phone'),(a,'approved'),(a,'contacted'),(a,'malformed'),(a,'uncertain'),(b,'other-owner')) q(owner,label);
  select id into prospect_id from public.levelupos_sales_prospects where user_id=a and firm_key='uncertain';
  insert into public.levelupos_gmail_deliveries (id,user_id,prospect_id,prospect_version,approved_at,recipient,status)
  values(gen_random_uuid(),a,prospect_id,0,now(),'test@example.com','uncertain');
  select to_jsonb(p) into before_approved from public.levelupos_sales_prospects p where user_id=a and firm_key='approved';
  select to_jsonb(p) into before_other from public.levelupos_sales_prospects p where user_id=b;
  select to_jsonb(p) into before_sent from public.levelupos_sales_prospects p where user_id=a and firm_key='uncertain';
  select draft into before_phone from public.levelupos_sales_prospects where user_id=a and firm_key='phone';
  result:=public.levelupos_sales_shared_email(a,t,null);
  if (result->>'changed')::int<>2 or (result->>'skipped')::int<>1 then raise exception 'Wrong preview counts: %',result; end if;
  if exists(select 1 from public.levelupos_sales_email_templates where user_id=a) then raise exception 'Preview wrote template'; end if;
  -- Stale preview token fails atomically.
  update public.levelupos_sales_prospects set version=version+1 where user_id=a and firm_key='email';
  begin
    perform public.levelupos_sales_shared_email(a,t,result->>'token');
    raise exception 'Stale token applied';
  exception when serialization_failure then null; end;
  result:=public.levelupos_sales_shared_email(a,t,null);
  result:=public.levelupos_sales_shared_email(a,t,result->>'token');
  if (result->>'changed')::int<>2 or (result->>'revision')::int<>1 then raise exception 'Wrong apply counts'; end if;
  if not exists(select 1 from public.levelupos_sales_prospects where user_id=a and firm_key='email' and approved_at is null and touches='[]'
    and draft->>'subject'='Specific subject' and draft->>'body' like 'Hi Jane,%sample workflow could reduce callbacks.%Updated fictional credibility paragraph%Would your intake manager have 15 minutes next week?%Fixture mailing address'
    and suggestions->>'email_body'=draft->>'body' and notes='Keep notes') then raise exception 'Personalization or footer lost'; end if;
  if (select draft from public.levelupos_sales_prospects where user_id=a and firm_key='phone')<>before_phone
     or not exists(select 1 from public.levelupos_sales_prospects where user_id=a and firm_key='phone' and suggestions->>'email_body' like '%Updated fictional credibility%')
    then raise exception 'Non-email draft was changed or suggestion missing'; end if;
  if (select to_jsonb(p) from public.levelupos_sales_prospects p where user_id=a and firm_key='approved')<>before_approved
    or (select to_jsonb(p) from public.levelupos_sales_prospects p where user_id=b)<>before_other
    or (select to_jsonb(p) from public.levelupos_sales_prospects p where user_id=a and firm_key='uncertain')<>before_sent
    then raise exception 'Protected row changed'; end if;
  -- Future external research RPC, real ingestion path but fictional data.
  run_id:=public.levelupos_sales_research_claim(a,'2099-02-01','external',1,1);
  result:=public.levelupos_sales_research_finish(a,run_id,jsonb_build_array(jsonb_build_object(
    'firm_key','future','source_id','future','title','future','rank',1,'fit','8/10','outlook','Unknown','reason','Fixture','blocker','Confirm','source','https://example.com',
    'recipient','test@example.com','suggested_channel','email','suggestions',jsonb_build_object('email_subject','Future subject','email_body',old),'draft',jsonb_build_object('channel','email','destination','test@example.com','subject','Future subject','body',old),
    'research_domain','future.example.com','research_evidence','{}'::jsonb)),1,0,0,0,0,0);
  if (result->>'inserted_count')::int<>1 or not exists(select 1 from public.levelupos_sales_prospects where user_id=a and firm_key='future' and suggestions->>'email_template_revision'='1' and draft->>'body' like '%Updated fictional credibility%') then raise exception 'Future research trigger failed'; end if;
  -- Reuse current saved proof as the parser anchor even after metrics are removed.
  t:=t||jsonb_build_object('proof','Second updated proof','use_shared_cta',true);
  result:=public.levelupos_sales_shared_email(a,t,null);
  result:=public.levelupos_sales_shared_email(a,t,result->>'token');
  if (result->>'changed')::int<>3 or not exists(select 1 from public.levelupos_sales_prospects where user_id=a and firm_key='email' and draft->>'body' like '%Second updated proof%Would a 15-minute call work?%') then raise exception 'Second revision failed'; end if;
  if has_function_privilege('authenticated','public.levelupos_sales_shared_email(uuid,jsonb,text)','EXECUTE') or has_table_privilege('authenticated','public.levelupos_sales_email_templates','UPDATE') then raise exception 'Unsafe grants'; end if;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000006102',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000006102","role":"authenticated"}',true);
do $$ begin
  if exists(select 1 from public.levelupos_sales_email_templates) then raise exception 'Cross-owner access'; end if;
end $$;
reset role;
rollback;
select 'Shared template regression passed' as result;
