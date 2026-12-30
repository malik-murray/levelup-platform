-- Reservations only. Manual UI confirmation still required per batch.
create or replace function public.levelupos_gmail_claim(p_user uuid,p_prospect uuid,p_version integer,p_delivery uuid) returns boolean
language plpgsql security invoker set search_path='' as $$
declare l public.levelupos_sales_prospects%rowtype; n integer; first_at timestamptz;last_at timestamptz;
begin
 -- Serialize all send reservations for this mailbox. No order is sent by SQL.
 perform 1 from public.levelupos_gmail_connections where user_id=p_user for update;
 if not found then return false; end if;
 select * into l from public.levelupos_sales_prospects where id=p_prospect and user_id=p_user for update;
 if not found or l.version<>p_version or l.approved_at is null or l.stage not in ('new','contacted') or l.draft->>'channel'<>'email' or nullif(trim(l.draft->>'destination'),'') is null or nullif(trim(l.draft->>'subject'),'') is null or nullif(trim(l.draft->>'body'),'') is null then return false; end if;
 n:=jsonb_array_length(l.touches);
 if n>=5 then return false;end if;
 if l.stage='contacted' then
  if n<1 then return false;end if;
  first_at:=(l.touches->0->>'at')::timestamptz;last_at:=(l.touches->(n-1)->>'at')::timestamptz;
  if first_at is null or last_at is null or now()<greatest(first_at+(array[4,8,12,18])[n]*interval '24 hours',last_at+interval '72 hours') then return false;end if;
 end if;
 if exists(select 1 from public.levelupos_sales_prospects p where p.user_id=p_user and p.stage='opt_out' and (lower(p.recipient)=lower(l.draft->>'destination') or lower(p.draft->>'destination')=lower(l.draft->>'destination') or exists(select 1 from jsonb_array_elements(p.touches) t where lower(t->>'destination')=lower(l.draft->>'destination')))) then return false;end if;
 if exists(select 1 from public.levelupos_gmail_deliveries where user_id=p_user and prospect_id=p_prospect and status in ('reserved','uncertain','sent_review')) then return false;end if;
 if (select count(*) from public.levelupos_gmail_deliveries where user_id=p_user and created_at>now()-interval '24 hours')>=100 then return false;end if;
 insert into public.levelupos_gmail_deliveries(id,user_id,prospect_id,prospect_version,approved_at,recipient) values(p_delivery,p_user,p_prospect,p_version,l.approved_at,l.draft->>'destination') on conflict do nothing;
 return found;
end;$$;
