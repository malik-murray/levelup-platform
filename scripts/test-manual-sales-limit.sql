-- Preview only. No provider calls. Roll back all fixtures.
begin;
do $$
declare
 u uuid:=gen_random_uuid();
 p uuid;
 ok boolean;
begin
 insert into auth.users(id,email) values(u,u::text||'@example.invalid');
 insert into public.levelupos_gmail_connections(user_id,email,refresh_cipher) values(u,'fixture@example.invalid','fixture');
 for i in 1..101 loop
   insert into public.levelupos_sales_prospects(user_id,firm_key,source_id,title,rank,fit,outlook,reason,blocker,source,draft,suggestions,approved_at)
   values(u,'firm'||i,'source'||i,'Fixture',i,'High','Unknown','Synthetic','Test','https://example.invalid',
     jsonb_build_object('channel','email','destination','test'||i||'@example.invalid','subject','Test','body','Test only'),'{}',now())
   returning id into p;
   ok:=public.levelupos_gmail_claim(u,p,0,gen_random_uuid());
   if ok is distinct from (i<=100) then raise exception 'Unexpected reservation %',i; end if;
 end loop;
 update public.levelupos_gmail_deliveries set created_at=now()-interval '25 hours'
 where id=(select id from public.levelupos_gmail_deliveries where user_id=u limit 1);
 if not public.levelupos_gmail_claim(u,p,0,gen_random_uuid()) then raise exception 'Expired attempt counted';end if;
end $$;
rollback;
