-- ISOLATED PREVIEW ONLY. Apply the refill and 100/100 queue migrations before this test.
begin;
-- Isolated preview only; no real data, no provider call, always roll back.
insert into auth.users (id,aud,role,email,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values ('00000000-0000-4000-8000-000000000191','authenticated','authenticated','refill-fixture-a@example.test','{}','{}',now(),now()),
('00000000-0000-4000-8000-000000000192','authenticated','authenticated','refill-fixture-b@example.test','{}','{}',now(),now()),
('00000000-0000-4000-8000-000000000190','authenticated','authenticated','refill-fixture-c@example.test','{}','{}',now(),now()),
('00000000-0000-4000-8000-000000000189','authenticated','authenticated','refill-fixture-d@example.test','{}','{}',now(),now());
set local role service_role;
do $test$
declare
 a uuid:='00000000-0000-4000-8000-000000000191';
 b uuid:='00000000-0000-4000-8000-000000000192';
 req uuid:='00000000-0000-4000-8000-000000000193';
 day date:=(now() at time zone 'America/New_York')::date;
 daily uuid;
 result jsonb;
 draft jsonb:='{"channel":"email","destination":"work@example.test","subject":"Fixture subject","body":"Synthetic body"}';
 item jsonb;
 arr jsonb;
begin
 result:=public.levelupos_sales_refill(a,req,'[]',0,0);
 if result->>'skipped'<>'daily_run_not_final' then raise exception 'Missing daily gate'; end if;
 daily:=public.levelupos_sales_research_claim(a,day,'external',1,1);
 perform public.levelupos_sales_research_finish(a,daily,'[]',0,0,1,0,0,0);
 item:=jsonb_build_object('firm_key','fixture one','source_id','fixture-refill-one','title','Fixture One','fit','8/10','outlook','Synthetic','reason','Fixture','blocker','Fixture','source','https://example.test','recipient','work@example.test','suggested_channel','email','suggestions',jsonb_build_object('email_body','Synthetic body','email_subject','Fixture subject','linkedin_body','Synthetic LinkedIn'),'draft',draft,'research_domain','example.test','research_evidence',jsonb_build_object('opportunity',jsonb_build_object('version',2),'score',8,'contact',jsonb_build_object('channel','email','destination','work@example.test','url','https://example.test/contact'),'alternatives',jsonb_build_object('linkedin',jsonb_build_object('destination','https://www.linkedin.com/in/fixture-one/','source','https://example.test/team'))));
 arr:=jsonb_build_array(item,item||'{"firm_key":"fixture other","source_id":"fixture-refill-other","title":"Fixture Other","research_domain":"other.example.test"}'::jsonb);
 result:=public.levelupos_sales_refill(a,req,arr,2,0);
 if (result->>'inserted_count')::int<>1 or (result->>'duplicate_count')::int<>1 then raise exception 'Dedup or insertion failed: %',result; end if;
 if not exists(select 1 from public.levelupos_sales_prospects where user_id=a and research_refill_run_id=req and stage='new' and approved_at is null and jsonb_array_length(touches)=0) then raise exception 'Invalid initial state'; end if;
 if public.levelupos_sales_email_ready_reserve(a)<>1 or public.levelupos_sales_linkedin_ready_reserve(a)<>1 then raise exception 'Dual queue count failed'; end if;
 result:=public.levelupos_sales_refill(a,req,arr,2,0);
 if (result->>'inserted_count')::int<>1 or (select count(*) from public.levelupos_sales_prospects where user_id=a)<>1 then raise exception 'Retry created duplicate'; end if;
 if (select inserted_count from public.levelupos_sales_research_runs where user_id=a and id=daily)<>0 then raise exception 'Daily run altered'; end if;
 begin
   perform public.levelupos_sales_refill(a,'00000000-0000-4000-8000-000000000194',jsonb_build_array(item||'{"research_evidence":{}}'::jsonb),1,0);
   raise exception 'Invalid evidence accepted';
 exception when others then if sqlerrm not like 'Invalid supplemental prospect evidence%' then raise; end if; end;
 if (select count(*) from public.levelupos_sales_refill_runs where user_id=a)<>1 then raise exception 'Failed input left ledger'; end if;
 perform public.levelupos_sales_refill(a,'00000000-0000-4000-8000-000000000195','[]',0,0);
 perform public.levelupos_sales_refill(a,'00000000-0000-4000-8000-000000000196','[]',0,0);
 result:=public.levelupos_sales_refill(a,'00000000-0000-4000-8000-000000000197','[]',0,0);
 if result->>'skipped'<>'daily_refill_limit' then raise exception 'Daily cap missing'; end if;
 if exists(select 1 from public.levelupos_sales_prospects where user_id=b) then raise exception 'Cross-owner mutation'; end if;
end;
$test$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000192',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000192","role":"authenticated"}',true);
do $test$
begin
 if (select count(*) from public.levelupos_sales_refill_runs)<>0 then raise exception 'Refill RLS leak'; end if;
 if has_function_privilege('authenticated','public.levelupos_sales_refill(uuid,uuid,jsonb,integer,integer)','execute') then raise exception 'Client can forge refill calls'; end if;
 if has_function_privilege('authenticated','public.levelupos_sales_email_ready_reserve(uuid)','execute') then raise exception 'Client can read email reserve RPC'; end if;
 if has_function_privilege('authenticated','public.levelupos_sales_linkedin_ready_reserve(uuid)','execute') then raise exception 'Client can read LinkedIn reserve RPC'; end if;
 if has_column_privilege('authenticated','public.levelupos_sales_prospects','research_refill_run_id','update') then raise exception 'Client can forge refill provenance'; end if;
end;
$test$;
reset role;
-- A second synthetic owner exercises the 100/100 low-water and exact reserve limit.
set local role service_role;
do $cap$
declare b uuid:='00000000-0000-4000-8000-000000000192'; day date:=(now() at time zone 'America/New_York')::date; daily uuid; result jsonb; rows jsonb;
begin
 daily:=public.levelupos_sales_research_claim(b,day,'external',1,1);
 perform public.levelupos_sales_research_finish(b,daily,'[]',0,0,1,0,0,0);
 insert into public.levelupos_sales_prospects(user_id,firm_key,source_id,title,rank,fit,outlook,reason,blocker,source,recipient,suggested_channel,suggestions,draft,research_domain,research_evidence)
 select b,'reserve '||n,'reserve-'||n,'Reserve '||n,n,'5/10','Fixture','Fixture','Fixture','https://example.test','reserve'||n||'@example.test','email',
   jsonb_build_object('email_body','Fixture','linkedin_body','LinkedIn fixture'),
   jsonb_build_object('channel','email','destination','reserve'||n||'@example.test','subject','Fixture','body','Fixture'),
   'reserve'||n||'.example.test',
   jsonb_build_object('contact',jsonb_build_object('channel','email','destination','reserve'||n||'@example.test','url','https://example.test/contact'),
     'alternatives',jsonb_build_object('linkedin',jsonb_build_object('destination','https://www.linkedin.com/in/reserve-'||n||'/','source','https://example.test/team')))
 from generate_series(1,99) n;
 select jsonb_agg(jsonb_build_object('firm_key','cap '||n,'source_id','cap-'||n,'title','Cap '||n,'fit','8/10','outlook','Synthetic','reason','Fixture','blocker','Fixture','source','https://example.test','recipient','cap'||n||'@example.test','suggested_channel','email','suggestions',jsonb_build_object('email_body','Synthetic body','email_subject','Fixture subject','linkedin_body','Synthetic LinkedIn'),'draft',jsonb_build_object('channel','email','destination','cap'||n||'@example.test','subject','Fixture','body','Synthetic body'),'research_domain','cap'||n||'.example.test','research_evidence',jsonb_build_object('opportunity',jsonb_build_object('version',2),'score',8,'contact',jsonb_build_object('channel','email','destination','cap'||n||'@example.test','url','https://example.test/contact'),'alternatives',jsonb_build_object('linkedin',jsonb_build_object('destination','https://www.linkedin.com/in/cap-'||n||'/','source','https://example.test/team'))))) into rows from generate_series(1,5) n;
 result:=public.levelupos_sales_refill(b,'00000000-0000-4000-8000-000000000198',rows,5,0);
 if (result->>'reserve_before')::int<>99 or (result->>'linkedin_reserve_before')::int<>99 or (result->>'inserted_count')::int<>1 then raise exception 'Incorrect reserve cap: %',result; end if;
 result:=public.levelupos_sales_refill(b,'00000000-0000-4000-8000-000000000199','[]',0,0);
 if result->>'skipped'<>'reserve_sufficient' then raise exception 'Low-water gate failed'; end if;
 if public.levelupos_sales_email_ready_reserve(b)<>100 or public.levelupos_sales_linkedin_ready_reserve(b)<>100 then raise exception 'Incorrect 100/100 reserve'; end if;
end;
$cap$;
-- Email can be full while LinkedIn remains short; refill must still run and email-only rows stay email-ready.
do $linkedin$
declare c uuid:='00000000-0000-4000-8000-000000000190'; day date:=(now() at time zone 'America/New_York')::date; daily uuid; result jsonb; item jsonb;
begin
 daily:=public.levelupos_sales_research_claim(c,day,'external',1,1);
 perform public.levelupos_sales_research_finish(c,daily,'[]',0,0,1,0,0,0);
 insert into public.levelupos_sales_prospects(user_id,firm_key,source_id,title,rank,fit,outlook,reason,blocker,source,recipient,suggested_channel,suggestions,draft,research_domain)
 select c,'mail '||n,'mail-'||n,'Mail '||n,n,'5/10','Fixture','Fixture','Fixture','https://example.test','mail'||n||'@example.test','email','{}',jsonb_build_object('channel','email','destination','mail'||n||'@example.test','subject','Fixture','body','Fixture'),'mail'||n||'.example.test' from generate_series(1,100) n;
 if public.levelupos_sales_email_ready_reserve(c)<>100 or public.levelupos_sales_linkedin_ready_reserve(c)<>0 then raise exception 'Email-only reserve setup failed'; end if;
 item:=jsonb_build_object('firm_key','linkedin fill','source_id','linkedin-fill','title','LinkedIn Fill','fit','8/10','outlook','Synthetic','reason','Fixture','blocker','Fixture','source','https://example.test','recipient','fill@example.test','suggested_channel','email','suggestions',jsonb_build_object('email_body','Synthetic body','email_subject','Fixture subject','linkedin_body','Synthetic LinkedIn'),'draft',jsonb_build_object('channel','email','destination','fill@example.test','subject','Fixture','body','Synthetic body'),'research_domain','fill.example.test','research_evidence',jsonb_build_object('opportunity',jsonb_build_object('version',2),'score',8,'contact',jsonb_build_object('channel','email','destination','fill@example.test','url','https://example.test/contact'),'alternatives',jsonb_build_object('linkedin',jsonb_build_object('destination','https://www.linkedin.com/in/fill-person/','source','https://example.test/team'))));
 result:=public.levelupos_sales_refill(c,'00000000-0000-4000-8000-000000000189',jsonb_build_array(item),1,0);
 if result->>'skipped' is not null or (result->>'inserted_count')::int<>1 then raise exception 'LinkedIn shortfall did not refill: %',result; end if;
 if public.levelupos_sales_email_ready_reserve(c)<>101 or public.levelupos_sales_linkedin_ready_reserve(c)<>1 then raise exception 'LinkedIn fill counts failed'; end if;
end;
$linkedin$;
-- The same three rows as the TypeScript reserve regression: whitespace, invalid primary
-- with valid alternate, and duplicate alternate/primary. SQL must count exactly one email.
do $parity$
declare d uuid:='00000000-0000-4000-8000-000000000189'; 
begin
  insert into public.levelupos_sales_prospects(user_id,firm_key,source_id,title,rank,fit,outlook,reason,blocker,source,recipient,suggested_channel,suggestions,draft,research_domain,research_evidence)
  select d,'parity '||n,'parity-'||n,'Parity '||n,n,'5/10','Fixture','Fixture','Fixture','https://example.test',email,'email',suggestions,draft,'parity-'||n||'.example.test',evidence
  from (values
    (1,'work@example.test','{"email_body":""}'::jsonb,jsonb_build_object('channel','email','destination','work@example.test','subject','Fixture','body',U&'\00A0\000A\0009'),'{}'::jsonb),
    (2,'invalid@bad','{"email_body":"Email","linkedin_body":"LinkedIn"}'::jsonb,'{"channel":"email","destination":"invalid@bad","subject":"Fixture","body":"Email"}'::jsonb,'{"alternatives":{"email":{"destination":"verified@example.test","source":"https://example.test/team"},"linkedin":{"destination":"https://www.linkedin.com/in/example-person/","source":"https://example.test/team"}}}'::jsonb),
    (3,'VERIFIED@example.test','{"email_body":"Email","linkedin_body":"LinkedIn"}'::jsonb,'{"channel":"email","destination":"VERIFIED@example.test","subject":"Fixture","body":"Email"}'::jsonb,'{"alternatives":{"linkedin":{"destination":"https://www.linkedin.com/in/example-person/extra","source":"https://example.test/team"}}}'::jsonb)
  ) f(n,email,suggestions,draft,evidence);
  if public.levelupos_sales_email_ready_reserve(d)<>1 or public.levelupos_sales_linkedin_ready_reserve(d)<>1 then raise exception 'Reserve parity regression'; end if;
  if public.levelupos_sales_ready_email('a..b@example.test') or public.levelupos_sales_ready_email('invalid@bad') or public.levelupos_sales_body_present(U&'\FEFF\00A0\0009') then raise exception 'Malformed or blank input accepted'; end if;
  if public.levelupos_sales_linkedin_destination('{"channel":"linkedin","destination":"https://www.linkedin.com/in/example-person/extra"}','{"contact":{"channel":"linkedin","destination":"https://www.linkedin.com/in/another/extra","url":"https://example.test/team"},"alternatives":{"linkedin":{"destination":"https://www.linkedin.com/in/example-person/","source":"https://example.test/team"}}}') is distinct from 'https://www.linkedin.com/in/example-person/' then raise exception 'LinkedIn alternate precedence regression'; end if;
end;
$parity$;

reset role;
rollback;
select 'Synthetic refill DB tests passed; transaction rolled back' as result;
