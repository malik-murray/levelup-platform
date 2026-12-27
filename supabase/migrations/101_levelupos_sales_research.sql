-- Apply after 100_levelupos_sales.sql in an isolated preview DB first.
-- Daily paid AI jobs are claimed once per user and Eastern calendar day.
begin;

create table public.levelupos_sales_research_runs (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    run_date date not null,
    mode text not null check (mode in ('scheduled', 'preview')),
    status text not null default 'running' check (status in ('running','completed','partial','failed')),
    started_at timestamptz not null default now(),
    finished_at timestamptz,
    target_count integer not null check (target_count between 1 and 20),
    candidate_count integer not null default 0 check (candidate_count between 0 and 40),
    qualified_count integer not null default 0 check (qualified_count between 0 and 40),
    rejected_count integer not null default 0 check (rejected_count between 0 and 40),
    duplicate_count integer not null default 0 check (duplicate_count between 0 and 40),
    inserted_count integer not null default 0 check (inserted_count between 0 and 20),
    batches_total integer not null check (batches_total between 1 and 5),
    batches_failed integer not null default 0 check (batches_failed between 0 and 5),
    search_calls integer not null default 0 check (search_calls between 0 and 100),
    input_tokens bigint not null default 0 check (input_tokens >= 0),
    output_tokens bigint not null default 0 check (output_tokens >= 0),
    error_code text check (error_code in ('all_batches_failed','some_batches_failed','insufficient_qualified','database_finalize_failed')),
    unique (user_id, run_date)
);
create index levelupos_sales_research_run_lookup on public.levelupos_sales_research_runs (user_id, run_date desc);
alter table public.levelupos_sales_research_runs enable row level security;
revoke all on public.levelupos_sales_research_runs from public, anon, authenticated;
grant select on public.levelupos_sales_research_runs to authenticated;
grant select, insert, update on public.levelupos_sales_research_runs to service_role;
create policy research_read_own on public.levelupos_sales_research_runs for select to authenticated using ((select auth.uid()) = user_id);

alter table public.levelupos_sales_prospects
    add column research_domain text check (research_domain is null or (char_length(research_domain) between 3 and 253 and research_domain = lower(research_domain))),
    add column research_run_id uuid references public.levelupos_sales_research_runs(id) on delete set null,
    add column research_evidence jsonb check (research_evidence is null or (jsonb_typeof(research_evidence) = 'object' and octet_length(research_evidence::text) <= 24000));
create unique index levelupos_sales_research_domain_unique
    on public.levelupos_sales_prospects (user_id, research_domain) where research_domain is not null;
-- Existing manual import and lifecycle edits retain only the columns they need.
-- The browser's authenticated role cannot forge AI provenance or change the
-- deduplication keys on a stored prospect. Service role is server-only.
revoke insert, update on public.levelupos_sales_prospects from authenticated;
grant insert (user_id, firm_key, source_id, title, rank, fit, outlook, reason, blocker, source,
    recipient, suggested_channel, suggestions, draft) on public.levelupos_sales_prospects to authenticated;
grant update (stage, draft, approved_at, touches, replied_at, discovery_at, won_at, notes, version, updated_at)
    on public.levelupos_sales_prospects to authenticated;
grant select, insert, update on public.levelupos_sales_prospects to service_role;

-- Server-only RPCs. The owner comes from explicit server configuration, never
-- a browser payload. Anonymous/authenticated roles cannot execute these.
create function public.levelupos_sales_research_claim(p_user_id uuid, p_date date, p_mode text, p_target integer, p_batches integer)
returns uuid language plpgsql security invoker set search_path = ''
as $$
declare claimed uuid;
begin
    insert into public.levelupos_sales_research_runs(user_id, run_date, mode, target_count, batches_total)
    values (p_user_id, p_date, p_mode, p_target, p_batches)
    on conflict (user_id, run_date) do nothing returning id into claimed;
    return claimed;
end;
$$;
revoke all on function public.levelupos_sales_research_claim(uuid,date,text,integer,integer) from public, anon, authenticated;
grant execute on function public.levelupos_sales_research_claim(uuid,date,text,integer,integer) to service_role;

-- Finish under one transaction and row lock. Insert at most target_count NEW
-- firms, skipping all existing firm-key, source-ID and domain collisions. Never
-- update drafts, notes, approval or opt-out of an existing prospect.
create function public.levelupos_sales_research_finish(
    p_user_id uuid, p_run_id uuid, p_rows jsonb, p_candidates integer, p_rejected integer,
    p_batches_failed integer, p_search_calls integer, p_input_tokens bigint, p_output_tokens bigint
) returns jsonb language plpgsql security invoker set search_path = ''
as $$
declare
    run public.levelupos_sales_research_runs%rowtype;
    item jsonb;
    inserted integer := 0;
    duplicates integer := 0;
    affected integer;
    final_status text;
    final_error text;
begin
    select * into run from public.levelupos_sales_research_runs
    where id = p_run_id and user_id = p_user_id for update;
    if not found then raise exception 'Research run not found'; end if;
    if run.status <> 'running' then return to_jsonb(run) - 'user_id'; end if;
    if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 40 or
        p_candidates is null or p_rejected is null or p_candidates < 0 or p_candidates > 40 or
        p_rejected < 0 or p_rejected + jsonb_array_length(p_rows) <> p_candidates or
        p_batches_failed is null or p_batches_failed < 0 or p_batches_failed > run.batches_total or
        p_search_calls is null or p_search_calls < 0 or p_search_calls > run.batches_total * 20 or
        p_input_tokens is null or p_input_tokens < 0 or p_output_tokens is null or p_output_tokens < 0 then
        raise exception 'Invalid research result counts';
    end if;
    if p_batches_failed = run.batches_total and jsonb_array_length(p_rows) <> 0 then raise exception 'Inconsistent failed result'; end if;

    for item in select value from jsonb_array_elements(p_rows) loop
        exit when inserted >= run.target_count;
        if jsonb_typeof(item->'research_evidence') is distinct from 'object' or
            nullif(item->>'research_domain','') is null or jsonb_typeof(item->'draft') is distinct from 'object' then
            raise exception 'Missing research evidence or draft';
        end if;
        insert into public.levelupos_sales_prospects
            (user_id, firm_key, source_id, title, rank, fit, outlook, reason, blocker, source,
            recipient, suggested_channel, suggestions, draft, research_domain, research_run_id, research_evidence)
        select p_user_id, i.firm_key, i.source_id, i.title, inserted + 1, i.fit, i.outlook, i.reason, i.blocker, i.source,
            i.recipient, i.suggested_channel, i.suggestions, i.draft, i.research_domain, p_run_id, i.research_evidence
        from jsonb_to_record(item) as i(firm_key text, source_id text, title text, fit text,
            outlook text, reason text, blocker text, source text, recipient text, suggested_channel text,
            suggestions jsonb, draft jsonb, research_domain text, research_evidence jsonb)
        on conflict do nothing;
        get diagnostics affected = row_count;
        if affected = 0 then duplicates := duplicates + 1; else inserted := inserted + affected; end if;
    end loop;

    final_status := case when p_batches_failed = run.batches_total then 'failed'
                         when inserted >= run.target_count then 'completed' else 'partial' end;
    final_error := case when p_batches_failed = run.batches_total then 'all_batches_failed'
                        when p_batches_failed > 0 then 'some_batches_failed'
                        when inserted < run.target_count then 'insufficient_qualified' else null end;
    update public.levelupos_sales_research_runs set status = final_status, finished_at = now(),
        candidate_count = p_candidates, rejected_count = p_rejected, qualified_count = jsonb_array_length(p_rows),
        duplicate_count = duplicates, inserted_count = inserted, batches_failed = p_batches_failed,
        search_calls = p_search_calls, input_tokens = p_input_tokens, output_tokens = p_output_tokens, error_code = final_error
    where id = p_run_id and user_id = p_user_id returning * into run;
    return to_jsonb(run) - 'user_id';
end;
$$;
revoke all on function public.levelupos_sales_research_finish(uuid,uuid,jsonb,integer,integer,integer,integer,bigint,bigint) from public, anon, authenticated;
grant execute on function public.levelupos_sales_research_finish(uuid,uuid,jsonb,integer,integer,integer,integer,bigint,bigint) to service_role;
commit;
