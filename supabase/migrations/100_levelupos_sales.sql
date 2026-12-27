-- Isolated CRM for LevelUpOS. Apply in an isolated preview project first.
begin;
create table public.levelupos_sales_prospects (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
    firm_key text not null check (char_length(firm_key) between 1 and 160),
    source_id text not null check (char_length(source_id) between 1 and 64),
    title text not null check (char_length(title) between 1 and 160),
    rank integer not null check (rank between 1 and 100000),
    fit text not null check (char_length(fit) between 1 and 120),
    outlook text not null check (char_length(outlook) between 1 and 200),
    reason text not null check (char_length(reason) between 1 and 1200),
    blocker text not null check (char_length(blocker) between 1 and 450),
    source text not null check (source like 'https://%' and char_length(source) <= 1500),
    recipient text not null default '' check (char_length(recipient) <= 260),
    suggested_channel text not null default '' check (char_length(suggested_channel) <= 80),
    suggestions jsonb not null check (jsonb_typeof(suggestions) = 'object' and octet_length(suggestions::text) <= 45000),
    stage text not null default 'new' check (stage in ('new','contacted','replied','discovery','proposal','won','lost','skipped','opt_out')),
    draft jsonb not null check (jsonb_typeof(draft) = 'object' and octet_length(draft::text) <= 22000),
    approved_at timestamptz,
    touches jsonb not null default '[]'::jsonb check (jsonb_typeof(touches) = 'array' and jsonb_array_length(touches) <= 5 and octet_length(touches::text) <= 120000),
    replied_at timestamptz,
    discovery_at timestamptz,
    won_at timestamptz,
    notes text not null default '' check (char_length(notes) <= 5000),
    version integer not null default 0 check (version >= 0),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (user_id, firm_key),
    unique (user_id, source_id)
);
create index levelupos_sales_user_created_idx on public.levelupos_sales_prospects (user_id, created_at desc, id);
alter table public.levelupos_sales_prospects enable row level security;
revoke all on public.levelupos_sales_prospects from public, anon;
grant select, insert, update on public.levelupos_sales_prospects to authenticated;
create policy sales_read_own on public.levelupos_sales_prospects for select to authenticated using ((select auth.uid()) = user_id);
create policy sales_insert_own on public.levelupos_sales_prospects for insert to authenticated with check ((select auth.uid()) = user_id);
create policy sales_update_own on public.levelupos_sales_prospects for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Invoker, not definer: RLS remains in force. The API validates fields first;
-- ignore both unique constraints atomically, so repeated reports never reset drafts
-- or resurrect an opted-out firm. Existing rows are never updated by imports.
create function public.levelupos_sales_import(p_items jsonb) returns integer
language plpgsql security invoker set search_path = ''
as $$
declare inserted_count integer;
begin
    if auth.uid() is null then raise exception 'Authentication required'; end if;
    if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 50 then
        raise exception 'Invalid import';
    end if;
    insert into public.levelupos_sales_prospects
        (user_id, firm_key, source_id, title, rank, fit, outlook, reason, blocker, source, recipient, suggested_channel, suggestions, draft)
    select auth.uid(), i.firm_key, i.source_id, i.title, i.rank, i.fit, i.outlook, i.reason, i.blocker,
        i.source, i.recipient, i.suggested_channel, i.suggestions, i.draft
    from jsonb_to_recordset(p_items) as i(firm_key text, source_id text, title text, rank integer, fit text,
        outlook text, reason text, blocker text, source text, recipient text, suggested_channel text, suggestions jsonb, draft jsonb)
    on conflict do nothing;
    get diagnostics inserted_count = row_count;
    return inserted_count;
end;
$$;
revoke all on function public.levelupos_sales_import(jsonb) from public, anon;
grant execute on function public.levelupos_sales_import(jsonb) to authenticated;
commit;
