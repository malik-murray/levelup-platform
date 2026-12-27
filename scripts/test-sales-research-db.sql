-- ISOLATED PREVIEW ONLY. Execute after migrations 100 through 103 as postgres.
-- The whole fixture transaction is rolled back; no real prospect, paid call or
-- message submission occurs. Do not run against the production project.
begin;
insert into auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('00000000-0000-4000-8000-000000000091', 'authenticated', 'authenticated', 'research-fixture-a@example.test', '{}'::jsonb, '{}'::jsonb, now(), now()),
 ('00000000-0000-4000-8000-000000000092', 'authenticated', 'authenticated', 'research-fixture-b@example.test', '{}'::jsonb, '{}'::jsonb, now(), now());

set local role service_role;
do $$
declare
    owner_a uuid := '00000000-0000-4000-8000-000000000091';
    owner_b uuid := '00000000-0000-4000-8000-000000000092';
    run_id uuid;
    run_b uuid;
    result jsonb;
    row_template jsonb := jsonb_build_object(
        'firm_key','fixture old','source_id','fixture-old','title','Fixture Old','fit','8/10','outlook','Unknown',
        'reason','Fictional research fixture','blocker','Confirm actual need','source','https://example.com/jobs',
        'recipient','office@example.com','suggested_channel','email','research_domain','example.com',
        'suggestions','{}'::jsonb,'draft',jsonb_build_object('channel','email','destination','office@example.com','subject','Fixture','body','Fixture only.'),
        'research_evidence',jsonb_build_object('fixture',true)
    );
    rows jsonb;
begin
    run_id := public.levelupos_sales_research_claim(owner_a, '2099-01-01', 'external', 1, 1);
    if run_id is null then raise exception 'Initial claim failed'; end if;
    if public.levelupos_sales_research_claim(owner_a, '2099-01-01', 'preview', 1, 1) is not null then
        raise exception 'Duplicate claim was not blocked';
    end if;
    run_b := public.levelupos_sales_research_claim(owner_b, '2099-01-01', 'preview', 1, 1);
    if run_b is null then raise exception 'Independent owner claim failed'; end if;

    insert into public.levelupos_sales_prospects
        (user_id,firm_key,source_id,title,rank,fit,outlook,reason,blocker,source,suggestions,draft,stage,notes,research_domain)
    values (owner_a,'fixture old','fixture-old','Fixture Old',1,'8/10','Unknown','Old fixture','Confirm','https://example.com/jobs','{}',
        '{"channel":"email","destination":"office@example.com","subject":"Old","body":"Old draft"}','opt_out','Preserve me','example.com');
    rows := jsonb_build_array(
        row_template || '{"firm_key":"fixture alias","source_id":"fixture-alias","title":"Fixture Alias"}',
        row_template || '{"firm_key":"fixture old","source_id":"fixture-newid","research_domain":"new.example.com"}',
        row_template || '{"firm_key":"fixture new","source_id":"fixture-new","title":"Fixture New","research_domain":"new.example.com"}',
        row_template || '{"firm_key":"fixture excess","source_id":"fixture-excess","title":"Fixture Excess","research_domain":"excess.example.com"}'
    );
    result := public.levelupos_sales_research_finish(owner_a,run_id,rows,4,0,0,3,100,100);
    if result->>'mode' <> 'external' or result->>'status' <> 'completed' or (result->>'inserted_count')::integer <> 1 or
        (result->>'duplicate_count')::integer <> 2 then raise exception 'Incorrect cap or dedup result: %', result; end if;
    if not exists (select 1 from public.levelupos_sales_prospects
        where user_id=owner_a and firm_key='fixture old' and stage='opt_out' and notes='Preserve me') then
        raise exception 'Existing opt-out or notes modified';
    end if;
    if (select count(*) from public.levelupos_sales_prospects where user_id=owner_a) <> 2 then
        raise exception 'Incorrect new row count';
    end if;
    if not exists (select 1 from public.levelupos_sales_prospects where user_id=owner_a and research_run_id=run_id and approved_at is null and stage='new') then
        raise exception 'New research record must be unapproved and linked to its run';
    end if;
    result := public.levelupos_sales_research_finish(owner_a,run_id,rows,4,0,0,3,100,100);
    if (result->>'inserted_count')::integer <> 1 or (select count(*) from public.levelupos_sales_prospects where user_id=owner_a) <> 2 then
        raise exception 'Finalization retry duplicated records';
    end if;
    result := public.levelupos_sales_research_finish(owner_b,run_b,'[]',0,0,1,0,0,0);
    if result->>'status' <> 'failed' or (result->>'inserted_count')::integer <> 0 then raise exception 'Failure not recorded accurately'; end if;
end;
$$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000092',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000092","role":"authenticated"}',true);
do $$
begin
    if (select count(*) from public.levelupos_sales_prospects where user_id='00000000-0000-4000-8000-000000000091') <> 0 then
        raise exception 'Cross-user prospect access';
    end if;
    if (select count(*) from public.levelupos_sales_research_runs where user_id='00000000-0000-4000-8000-000000000091') <> 0 then
        raise exception 'Cross-user research history access';
    end if;
    if (select count(*) from public.levelupos_sales_research_runs where user_id='00000000-0000-4000-8000-000000000092') <> 1 then
        raise exception 'Own run unavailable';
    end if;
    if has_function_privilege('authenticated','public.levelupos_sales_research_claim(uuid,date,text,integer,integer)','EXECUTE') or
       has_function_privilege('authenticated','public.levelupos_sales_research_finish(uuid,uuid,jsonb,integer,integer,integer,integer,bigint,bigint)','EXECUTE') or
       has_column_privilege('authenticated','public.levelupos_sales_prospects','research_evidence','UPDATE') then
        raise exception 'Client can forge paid runs or research provenance';
    end if;
    if has_table_privilege('authenticated','public.levelupos_sales_prospects','DELETE') or
       has_table_privilege('authenticated','public.levelupos_sales_prospects','TRUNCATE') or
       has_table_privilege('authenticated','public.levelupos_sales_prospects','TRIGGER') or
       has_table_privilege('authenticated','public.levelupos_sales_prospects','REFERENCES') or
       has_table_privilege('service_role','public.levelupos_sales_prospects','TRUNCATE') or
       has_table_privilege('service_role','public.levelupos_sales_research_runs','TRUNCATE') or
       has_table_privilege('anon','public.levelupos_sales_prospects','SELECT') then
        raise exception 'Unexpected inherited table-wide privileges';
    end if;
    if not has_column_privilege('authenticated','public.levelupos_sales_prospects','draft','UPDATE') then
        raise exception 'Existing draft workflow broken';
    end if;
end;
$$;
reset role;
rollback;
select 'Isolated research DB fixture checks passed; transaction rolled back.' as result;
