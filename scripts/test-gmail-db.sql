-- Preview-only synthetic fixtures; no mail is sent. Roll back all changes.
begin;
insert into auth.users(id,email) values ('b9100000-0000-4000-8000-000000000001','gmail-fixture-one@example.invalid'),('b9100000-0000-4000-8000-000000000002','gmail-fixture-two@example.invalid');
set local role service_role;
do $$
declare u uuid:='b9100000-0000-4000-8000-000000000001';other_user uuid:='b9100000-0000-4000-8000-000000000002';
 p uuid:='b9100000-0000-4000-8000-000000000011'; d uuid:='b9100000-0000-4000-8000-000000000021'; d2 uuid:='b9100000-0000-4000-8000-000000000022';
begin
 insert into public.levelupos_gmail_connections(user_id,email,refresh_cipher) values(u,'gmail-fixture-one@example.invalid','synthetic-cipher'),(other_user,'gmail-fixture-two@example.invalid','synthetic-cipher');
 insert into public.levelupos_sales_prospects(id,user_id,firm_key,source_id,title,rank,fit,outlook,reason,blocker,source,draft,suggestions,approved_at)
 values(p,u,'gmail fixture','gmail-fixture','Gmail fixture',1,'8/10','Unknown','Synthetic','Verify','https://example.com','{"channel":"email","destination":"test@example.invalid","subject":"Fixture","body":"Test only"}','{}',now());
 if public.levelupos_gmail_claim(other_user,p,0,d) then raise exception 'Cross owner claim accepted';end if;
 if public.levelupos_gmail_claim(u,p,1,d) then raise exception 'Stale claim accepted';end if;
 if not public.levelupos_gmail_claim(u,p,0,d) then raise exception 'Approved claim failed';end if;
 if public.levelupos_gmail_claim(u,p,0,d2) then raise exception 'Duplicate claim accepted';end if;
 if public.levelupos_gmail_finish(other_user,d,'fake','fake') is not null then raise exception 'Cross owner receipt accepted';end if;
 if public.levelupos_gmail_finish(u,d,'fake-message','fake-thread')<>'sent' then raise exception 'Receipt failed';end if;
 if public.levelupos_gmail_finish(u,d,'fake-message','fake-thread')<>'sent' then raise exception 'Idempotent receipt failed';end if;
 if not exists(select 1 from public.levelupos_sales_prospects where id=p and stage='contacted' and version=1 and approved_at is null and jsonb_array_length(touches)=1) then raise exception 'CRM not updated exactly once';end if;
 if public.levelupos_gmail_claim(u,p,1,d2) then raise exception 'Unapproved follow-up accepted';end if;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','b9100000-0000-4000-8000-000000000001',true);
do $$begin
 begin perform refresh_cipher from public.levelupos_gmail_connections;raise exception 'Owner read token allowed';exception when insufficient_privilege then null;end;
 begin perform * from public.levelupos_gmail_deliveries;raise exception 'Owner read receipt table allowed';exception when insufficient_privilege then null;end;
 begin perform public.levelupos_gmail_claim('b9100000-0000-4000-8000-000000000001','b9100000-0000-4000-8000-000000000011',1,'b9100000-0000-4000-8000-000000000022');raise exception 'Client called service RPC';exception when insufficient_privilege then null;end;
end $$;
reset role;
rollback;
select 'Gmail claim, duplicate prevention, exact receipt, client isolation, stale and cross-owner denial passed; all fixtures rolled back' as result;
