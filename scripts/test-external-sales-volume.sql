-- Preview only. Synthetic companies, no delivery calls.
begin;
do $$
declare
  owner_id uuid := gen_random_uuid();
  run_id uuid;
  rows_json jsonb;
  result jsonb;
begin
  insert into auth.users(id,email) values(owner_id,owner_id::text||'@example.invalid');
  begin
    perform public.levelupos_sales_research_claim(owner_id,current_date,'scheduled',100,1);
    raise exception 'Paid limit changed';
  exception when check_violation then null; end;
  run_id := public.levelupos_sales_research_claim(owner_id,current_date,'external',100,1);
  select jsonb_agg(jsonb_build_object('firm_key','test'||i,'source_id','test'||i,'title','Test '||i,
      'fit','High','outlook','Unknown','reason','Test','blocker','Test','source','https://example.invalid',
      'recipient','team@'||i||'.invalid','suggested_channel','email','suggestions','{}'::jsonb,
      'draft','{}'::jsonb,'research_domain',i||'.invalid','research_evidence','{}'::jsonb))
  into rows_json from generate_series(1,105) i;
  result := public.levelupos_sales_research_finish(owner_id,run_id,rows_json,1000,895,0,0,0,0);
  if (result->>'inserted_count')::int is distinct from 100 or
     (select count(*) from public.levelupos_sales_prospects where user_id=owner_id and approved_at is null and stage='new' and touches='[]'::jsonb)<>100
     or public.levelupos_sales_research_claim(owner_id,current_date,'external',100,1) is not null then
    raise exception 'Capacity or replay check failed';
  end if;
end $$;
rollback;
