-- Expand only the external, no-API research feed. Keep paid provider bounds.
alter table public.levelupos_sales_research_runs
    drop constraint levelupos_sales_research_runs_target_count_check,
    add constraint levelupos_sales_research_runs_target_count_check check (target_count between 1 and (case when mode='external' then 100 else 20 end)),
    drop constraint levelupos_sales_research_runs_inserted_count_check,
    add constraint levelupos_sales_research_runs_inserted_count_check check (inserted_count between 0 and (case when mode='external' then 100 else 20 end)),
    drop constraint levelupos_sales_research_runs_candidate_count_check,
    add constraint levelupos_sales_research_runs_candidate_count_check check (candidate_count between 0 and (case when mode='external' then 1000 else 40 end)),
    drop constraint levelupos_sales_research_runs_rejected_count_check,
    add constraint levelupos_sales_research_runs_rejected_count_check check (rejected_count between 0 and (case when mode='external' then 1000 else 40 end)),
    drop constraint levelupos_sales_research_runs_qualified_count_check,
    add constraint levelupos_sales_research_runs_qualified_count_check check (qualified_count between 0 and (case when mode='external' then 120 else 40 end)),
    drop constraint levelupos_sales_research_runs_duplicate_count_check,
    add constraint levelupos_sales_research_runs_duplicate_count_check check (duplicate_count between 0 and (case when mode='external' then 120 else 40 end));

create or replace function public.levelupos_sales_research_finish(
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
    if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > (case when run.mode='external' then 120 else 40 end) or
        p_candidates is null or p_rejected is null or p_candidates < 0 or p_candidates > (case when run.mode='external' then 1000 else 40 end) or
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
