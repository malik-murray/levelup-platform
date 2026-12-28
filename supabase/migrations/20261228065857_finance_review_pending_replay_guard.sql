create or replace function public.levelupos_ingest_transaction_review(p_owner uuid,p_item uuid,p_row jsonb,p_suggested uuid default null,p_removed text default null)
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
 -- A cursor replay may contain the older pending authorization after posting. Never reopen it.
 if incoming.pending and (
   exists(select 1 from public.transactions t where t.user_id=p_owner and t.account_id=incoming.account_id and not t.pending and t.original_pending_transaction_id=incoming.plaid_transaction_id and t.plaid_transaction_id<>incoming.plaid_transaction_id)
   or exists(select 1 from public.levelupos_transaction_review t where t.user_id=p_owner and t.plaid_item_id=p_item and t.account_id=incoming.account_id and not t.pending and t.original_pending_transaction_id=incoming.plaid_transaction_id and t.plaid_transaction_id<>incoming.plaid_transaction_id)
 ) then return 'stale_pending';end if;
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
