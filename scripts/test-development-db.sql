-- Execute only in a disposable preview DB with a provisioned owner, as admin.
begin;
do $$
declare u uuid; tid uuid; k text;
begin
 select user_id into u from public.levelupos_development_settings limit 1;
 if u is null then raise exception 'Provision preview owner first'; end if;
 k:='test:'||gen_random_uuid()::text;
 insert into public.levelupos_development_tasks(user_id,dedupe_key,title,description,evidence,acceptance,status)
 values(u,k,'Test approval','Preview-only test','Verified test','Tests pass','proposed') returning id into tid;
 perform set_config('test.development_owner',u::text,true);
 perform set_config('test.development_task',tid::text,true);
 begin
   update public.levelupos_development_tasks set status='working' where id=tid;
   raise exception 'Unapproved working accepted';
 exception when check_violation then null; end;
 update public.levelupos_development_tasks set status='approved',approved_at=now(),approved_revision=1 where id=tid;
 update public.levelupos_development_tasks set status='working' where id=tid;
 begin
   update public.levelupos_development_tasks set status='review',pr_number=1,head_sha=repeat('a',40) where id=tid;
   raise exception 'Untested review accepted';
 exception when check_violation then null; end;
 update public.levelupos_development_tasks set status='review',pr_number=1,head_sha=repeat('a',40),tests_passed=true,validation_summary='Checks pass' where id=tid;
 begin
   update public.levelupos_development_tasks set status='merge_approved',approved_sha=repeat('b',40),merge_approved_at=now() where id=tid;
   raise exception 'Wrong SHA accepted';
 exception when check_violation then null; end;
 update public.levelupos_development_tasks set status='merge_approved',approved_sha=repeat('a',40),merge_approved_at=now() where id=tid;
 if has_table_privilege('authenticated','public.levelupos_development_tasks','UPDATE') or has_table_privilege('anon','public.levelupos_development_tasks','SELECT') then
   raise exception 'Unexpected client grants'; end if;
end $$;
select set_config('request.jwt.claim.sub',current_setting('test.development_owner'),true);
set local role authenticated;
do $$ begin
 if not exists(select 1 from public.levelupos_development_tasks where id=current_setting('test.development_task')::uuid) then raise exception 'Owner read denied';end if;
end $$;
select set_config('request.jwt.claim.sub','ffffffff-ffff-4fff-8fff-ffffffffffff',true);
do $$ begin
 if exists(select 1 from public.levelupos_development_tasks where id=current_setting('test.development_task')::uuid) then raise exception 'Cross-owner read allowed';end if;
end $$;
reset role;
rollback;
select 'development DB tests passed' as result;

