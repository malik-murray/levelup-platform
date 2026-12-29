begin;
create table public.levelupos_gmail_connections(
 user_id uuid primary key references auth.users(id) on delete cascade,
 email text not null, refresh_cipher text not null, connected_at timestamptz not null default now()
);
create table public.levelupos_gmail_deliveries(
 id uuid primary key, user_id uuid not null references auth.users(id) on delete cascade,
 prospect_id uuid not null references public.levelupos_sales_prospects(id),
 prospect_version integer not null, approved_at timestamptz not null, recipient text not null,
 status text not null default 'reserved' check(status in ('reserved','uncertain','sent','sent_review')),
 message_id text, thread_id text, created_at timestamptz not null default now(), accepted_at timestamptz, last_checked_at timestamptz,
 unique(user_id,prospect_id,approved_at),unique(user_id,message_id)
);
create index levelupos_gmail_delivery_lookup on public.levelupos_gmail_deliveries(user_id,prospect_id,created_at desc);
alter table public.levelupos_gmail_connections enable row level security;
alter table public.levelupos_gmail_deliveries enable row level security;
revoke all on public.levelupos_gmail_connections,public.levelupos_gmail_deliveries from public,anon,authenticated;
grant select,insert,update,delete on public.levelupos_gmail_connections to service_role;
grant select,insert,update on public.levelupos_gmail_deliveries to service_role;

create function public.levelupos_gmail_claim(p_user uuid,p_prospect uuid,p_version integer,p_delivery uuid) returns boolean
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
 if (select count(*) from public.levelupos_gmail_deliveries where user_id=p_user and created_at>now()-interval '24 hours')>=20 then return false;end if;
 insert into public.levelupos_gmail_deliveries(id,user_id,prospect_id,prospect_version,approved_at,recipient) values(p_delivery,p_user,p_prospect,p_version,l.approved_at,l.draft->>'destination') on conflict do nothing;
 return found;
end;$$;

create function public.levelupos_gmail_finish(p_user uuid,p_delivery uuid,p_message text,p_thread text) returns text
language plpgsql security invoker set search_path='' as $$
declare d public.levelupos_gmail_deliveries%rowtype; l public.levelupos_sales_prospects%rowtype; result text:='sent_review'; stamp timestamptz:=now();
begin
 if p_message is null or p_thread is null or length(p_message)>128 or length(p_thread)>128 then raise exception 'Invalid receipt';end if;
 select * into d from public.levelupos_gmail_deliveries where user_id=p_user and id=p_delivery for update;
 if not found then return null;end if;
 if d.status in ('sent','sent_review') then return d.status;end if;
 if d.status not in ('reserved','uncertain') then return null;end if;
 select * into l from public.levelupos_sales_prospects where user_id=p_user and id=d.prospect_id for update;
 if found and l.version=d.prospect_version and l.approved_at=d.approved_at and l.stage in ('new','contacted') then
  update public.levelupos_sales_prospects set stage='contacted',approved_at=null,
  touches=l.touches||jsonb_build_array(l.draft||jsonb_build_object('at',stamp,'approved_at',l.approved_at)),
  draft=l.draft||jsonb_build_object('subject','','body',''),version=l.version+1,updated_at=stamp
  where id=l.id and user_id=p_user and version=l.version;
  if found then result:='sent';end if;
 end if;
 update public.levelupos_gmail_deliveries set status=result,message_id=p_message,thread_id=p_thread,accepted_at=stamp where id=p_delivery and user_id=p_user;
 return result;
end;$$;
revoke all on function public.levelupos_gmail_claim(uuid,uuid,integer,uuid),public.levelupos_gmail_finish(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.levelupos_gmail_claim(uuid,uuid,integer,uuid),public.levelupos_gmail_finish(uuid,uuid,text,text) to service_role;
commit;
