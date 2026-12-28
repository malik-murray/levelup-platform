-- Separate queue: no unconfirmed bank transaction reaches the existing ledger.
alter table public.transactions add column review_confirmed_at timestamptz;
create table public.levelupos_transaction_review (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 plaid_item_id uuid not null references public.plaid_items(id) on delete cascade,
 account_id uuid not null references public.accounts(id) on delete cascade,
 plaid_transaction_id text not null unique,
 original_pending_transaction_id text,
 date date not null,
 amount numeric not null,
 source_name text,
 source_note text,
 iso_currency_code text,
 pending boolean not null default false,
 bank_transfer boolean not null default false,
 payload jsonb not null,
 suggested_category_id uuid references public.categories(id) on delete set null,
 draft_name text,
 draft_note text,
 draft_category_id uuid references public.categories(id) on delete set null,
 draft_is_transfer boolean,
 version integer not null default 0,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 removed_at timestamptz,
 notified_at timestamptz,
 next_notification_at timestamptz not null default now()
);
create index levelupos_tx_review_owner on public.levelupos_transaction_review(user_id,created_at desc) where removed_at is null;
create index levelupos_tx_review_notify on public.levelupos_transaction_review(next_notification_at) where removed_at is null and notified_at is null;
create index levelupos_tx_review_item on public.levelupos_transaction_review(plaid_item_id);
create index levelupos_tx_review_account on public.levelupos_transaction_review(account_id);
create index levelupos_tx_review_suggested on public.levelupos_transaction_review(suggested_category_id);
create index levelupos_tx_review_draft_category on public.levelupos_transaction_review(draft_category_id);
alter table public.levelupos_transaction_review enable row level security;
revoke all on public.levelupos_transaction_review from public,anon,authenticated;
grant select(id,user_id,account_id,date,amount,source_name,source_note,iso_currency_code,pending,bank_transfer,suggested_category_id,draft_name,draft_note,draft_category_id,draft_is_transfer,version,created_at,updated_at,removed_at,notified_at) on public.levelupos_transaction_review to authenticated;
grant all on public.levelupos_transaction_review to service_role;
create policy transaction_review_owner on public.levelupos_transaction_review for select to authenticated using ((select auth.uid())=user_id);

-- Bank ingress and finalization share a short per-owner lock. All writes use the service role
-- after the server verifies the Plaid item owner or the signed-in reviewer.
create function public.levelupos_ingest_transaction_review(p_owner uuid,p_item uuid,p_row jsonb,p_suggested uuid default null,p_removed text default null)
returns text language plpgsql security invoker set search_path='' as $$
declare incoming public.transactions%rowtype; ledger public.transactions%rowtype; staged public.levelupos_transaction_review%rowtype; changed boolean; initial_category uuid;
begin
 if not exists(select 1 from public.plaid_items where id=p_item and user_id=p_owner) then raise exception 'Item ownership mismatch';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_owner::text||':transaction-review',0));
 if p_removed is not null then
  update public.levelupos_transaction_review set removed_at=now(),updated_at=now(),version=version+1 where user_id=p_owner and plaid_item_id=p_item and plaid_transaction_id=p_removed and removed_at is null;
  update public.transactions set removed_at=now() where user_id=p_owner and plaid_item_id=p_item and plaid_transaction_id=p_removed and removed_at is null;
  return 'removed';
 end if;
 incoming:=jsonb_populate_record(null::public.transactions,p_row);
 if incoming.user_id is distinct from p_owner or incoming.plaid_item_id is distinct from p_item or incoming.plaid_transaction_id is null or incoming.amount is null or incoming.date is null or incoming.pending is null then raise exception 'Invalid bank transaction';end if;
 if not exists(select 1 from public.accounts where id=incoming.account_id and user_id=p_owner and plaid_item_id=p_item) then raise exception 'Account ownership mismatch';end if;
 if p_suggested is not null and exists(select 1 from public.categories where id=p_suggested and user_id=p_owner and coalesce(kind,'category')='category' and not is_archived) then initial_category:=p_suggested;end if;
 -- Same Plaid ID or explicit pending-to-posted linkage, no fuzzy merge.
 select * into ledger from public.transactions where user_id=p_owner and account_id=incoming.account_id and (plaid_item_id=p_item or plaid_item_id is null) and
 (plaid_transaction_id=incoming.plaid_transaction_id or (not incoming.pending and pending and plaid_transaction_id=incoming.pending_transaction_id))
 order by (plaid_transaction_id=incoming.plaid_transaction_id) desc limit 1 for update;
 if found then
  update public.transactions set plaid_transaction_id=incoming.plaid_transaction_id, pending_transaction_id=incoming.pending_transaction_id,original_pending_transaction_id=coalesce(ledger.original_pending_transaction_id, incoming.original_pending_transaction_id),date=incoming.date,transaction_datetime=incoming.transaction_datetime,amount=incoming.amount,pending=incoming.pending,iso_currency_code=incoming.iso_currency_code,payment_channel=incoming.payment_channel,plaid_category=incoming.plaid_category,plaid_personal_finance_category=incoming.plaid_personal_finance_category,raw_plaid_transaction=incoming.raw_plaid_transaction,removed_at=null,plaid_item_id=p_item
  where id=ledger.id and user_id=p_owner;
  return 'ledger_updated';
 end if;
 select * into staged from public.levelupos_transaction_review where user_id=p_owner and plaid_item_id=p_item and account_id=incoming.account_id and
 (plaid_transaction_id=incoming.plaid_transaction_id or (not incoming.pending and pending and plaid_transaction_id=incoming.pending_transaction_id))
 order by (plaid_transaction_id=incoming.plaid_transaction_id) desc limit 1 for update;
 if found then
  changed:=staged.pending is distinct from incoming.pending or staged.amount is distinct from incoming.amount or staged.date is distinct from incoming.date or staged.source_name is distinct from incoming.name or staged.source_note is distinct from incoming.note or staged.iso_currency_code is distinct from incoming.iso_currency_code or staged.removed_at is not null or staged.bank_transfer is distinct from coalesce(incoming.is_transfer,false);
  update public.levelupos_transaction_review set plaid_transaction_id=incoming.plaid_transaction_id,original_pending_transaction_id=coalesce(staged.original_pending_transaction_id,incoming.original_pending_transaction_id),date=incoming.date,amount=incoming.amount,source_name=incoming.name,source_note=incoming.note,pending=incoming.pending,bank_transfer=coalesce(incoming.is_transfer,false),iso_currency_code=incoming.iso_currency_code,payload=p_row,suggested_category_id=coalesce(initial_category,staged.suggested_category_id),removed_at=null,updated_at=now(),version=version+case when changed then 1 else 0 end,
  notified_at=case when changed then null else notified_at end,next_notification_at=case when changed then now() else next_notification_at end
  where id=staged.id;
  return case when staged.pending and not incoming.pending then 'posted' else 'staged_updated' end;
 end if;
 insert into public.levelupos_transaction_review(user_id,plaid_item_id,account_id,plaid_transaction_id,original_pending_transaction_id,date,amount,source_name,source_note,pending,bank_transfer,iso_currency_code,payload,suggested_category_id)
 values(p_owner,p_item,incoming.account_id,incoming.plaid_transaction_id,incoming.original_pending_transaction_id,incoming.date,incoming.amount,incoming.name,incoming.note,incoming.pending,coalesce(incoming.is_transfer,false),incoming.iso_currency_code,p_row,initial_category);
 return 'staged_new';
end $$;
revoke all on function public.levelupos_ingest_transaction_review(uuid,uuid,jsonb,uuid,text) from public,anon,authenticated;
grant execute on function public.levelupos_ingest_transaction_review(uuid,uuid,jsonb,uuid,text) to service_role;

create function public.levelupos_confirm_transaction_review(p_owner uuid,p_id uuid,p_version integer,p_name text,p_note text,p_category uuid,p_transfer boolean,p_confirm boolean)
returns text language plpgsql security invoker set search_path='' as $$
declare s public.levelupos_transaction_review%rowtype; b public.transactions%rowtype;
begin
 if p_owner is null or p_id is null or p_version is null or p_name is null or char_length(trim(p_name)) not between 1 and 240 or char_length(coalesce(p_note,''))>1000 or p_transfer is null or p_confirm is null then raise exception 'Invalid review';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_owner::text||':transaction-review',0));
 select * into s from public.levelupos_transaction_review where id=p_id and user_id=p_owner for update;
 if not found then
  if p_confirm and exists(select 1 from public.transactions where id=p_id and user_id=p_owner and synced_from_plaid) then return 'confirmed';end if;
  raise exception 'Review not found';
 end if;
 if s.removed_at is not null or s.version<>p_version then raise exception 'Transaction changed; refresh before confirming';end if;
 if p_category is not null and not exists(select 1 from public.categories where id=p_category and user_id=p_owner and coalesce(kind,'category')='category' and not is_archived) then raise exception 'Invalid category';end if;
 if p_confirm and s.pending then raise exception 'Pending bank charge must post before final confirmation';end if;
 if p_confirm and p_category is null and not p_transfer then raise exception 'Choose a category before confirming';end if;
 if not p_confirm then
  update public.levelupos_transaction_review set draft_name=trim(p_name),draft_note=coalesce(p_note,''),draft_category_id=p_category,draft_is_transfer=p_transfer,version=version+1,updated_at=now() where id=p_id;
  return 'draft_saved';
 end if;
 b:=jsonb_populate_record(null::public.transactions,s.payload);
 insert into public.transactions(id,user_id,account_id,plaid_item_id,plaid_transaction_id,pending_transaction_id,original_pending_transaction_id,date,transaction_datetime,amount,name,note,person,pending,iso_currency_code,payment_channel,plaid_category,plaid_personal_finance_category,raw_plaid_transaction,synced_from_plaid,is_transfer,category_id,categorization_method,categorization_confidence,notified_at,removed_at,review_confirmed_at)
 values(s.id,p_owner,s.account_id,s.plaid_item_id,s.plaid_transaction_id,b.pending_transaction_id,s.original_pending_transaction_id,s.date,b.transaction_datetime,s.amount,trim(p_name),coalesce(p_note,''),coalesce(b.person,'Malik'),false,s.iso_currency_code,b.payment_channel,b.plaid_category,b.plaid_personal_finance_category,b.raw_plaid_transaction,true,p_transfer,p_category,'user_override',1,s.notified_at,null,now());
 delete from public.levelupos_transaction_review where id=p_id and user_id=p_owner;
 return 'confirmed';
end $$;
revoke all on function public.levelupos_confirm_transaction_review(uuid,uuid,integer,text,text,uuid,boolean,boolean) from public,anon,authenticated;
grant execute on function public.levelupos_confirm_transaction_review(uuid,uuid,integer,text,text,uuid,boolean,boolean) to service_role;

create function public.levelupos_claim_transaction_review_notifications(p_owner uuid default null)
returns table(id uuid,user_id uuid,version integer)
language sql security invoker set search_path='' as $$
 with due as (
 select r.id from public.levelupos_transaction_review r
 where r.removed_at is null and r.notified_at is null and r.next_notification_at<=now() and (p_owner is null or r.user_id=p_owner)
 order by r.next_notification_at,r.created_at limit 100 for update skip locked
 )
 update public.levelupos_transaction_review r set next_notification_at=now()+interval '15 minutes' from due where r.id=due.id returning r.id,r.user_id,r.version;
$$;
revoke all on function public.levelupos_claim_transaction_review_notifications(uuid) from public,anon,authenticated;
grant execute on function public.levelupos_claim_transaction_review_notifications(uuid) to service_role;

create function public.levelupos_transaction_review_summary(p_month date) returns jsonb
language sql security invoker set search_path='' stable as $$
 select jsonb_build_object('review_count',(select count(id) from public.levelupos_transaction_review where user_id=auth.uid() and removed_at is null),
 'ready_count',(select count(id) from public.levelupos_transaction_review where user_id=auth.uid() and removed_at is null and not pending),
 'unreviewed_spend',(select coalesce(sum(-amount),0) from public.levelupos_transaction_review where user_id=auth.uid() and removed_at is null and not pending and amount<0 and not bank_transfer and (iso_currency_code is null or iso_currency_code='USD') and date>=p_month and date<p_month+interval '1 month'),
 'ledger_spend',(select coalesce(sum(-amount),0) from public.transactions where user_id=auth.uid() and removed_at is null and not pending and amount<0 and not is_transfer and (iso_currency_code is null or iso_currency_code='USD') and date>=p_month and date<p_month+interval '1 month'),
 'ledger_income',(select coalesce(sum(amount),0) from public.transactions where user_id=auth.uid() and removed_at is null and not pending and amount>0 and not is_transfer and (iso_currency_code is null or iso_currency_code='USD') and date>=p_month and date<p_month+interval '1 month'))
$$;
revoke all on function public.levelupos_transaction_review_summary(date) from public,anon,authenticated;
grant execute on function public.levelupos_transaction_review_summary(date) to authenticated;
