-- One owner-scoped shared first-outreach template. No sending or approval.
begin;
create table public.levelupos_sales_email_templates (
    user_id uuid primary key references auth.users(id) on delete cascade,
    template jsonb not null check (jsonb_typeof(template)='object' and octet_length(template::text)<=14000),
    revision integer not null default 1 check (revision>=1),
    updated_at timestamptz not null default now()
);
alter table public.levelupos_sales_email_templates enable row level security;
revoke all on public.levelupos_sales_email_templates from public, anon, authenticated, service_role;
grant select on public.levelupos_sales_email_templates to authenticated;
grant select, insert, update on public.levelupos_sales_email_templates to service_role;
create policy sales_email_template_read_own on public.levelupos_sales_email_templates
    for select to authenticated using ((select auth.uid())=user_id);

-- Conservative parser: never treat an arbitrary personal paragraph as shared.
-- Source extraction is explicitly previewed; destination replacement is stricter.
create function public.levelupos_sales_split_email(p_body text, p_previous jsonb, p_source boolean default false)
returns jsonb language plpgsql immutable security invoker set search_path=''
as $$
declare
    parts text[];
    proof_i integer := 0; cta_i integer := 0; sig_i integer := 0; opt_i integer := 0;
    i integer; n integer; offer_text text; opt_line text; rest text;
begin
    if p_body is null or char_length(p_body)>5000 or btrim(p_body)='' then return null; end if;
    parts := regexp_split_to_array(replace(p_body,E'\r\n',E'\n'), E'\n[[:blank:]]*\n+');
    n := coalesce(array_length(parts,1),0);
    if n<5 then return null; end if;
    for i in 2..n loop
        if (parts[i]=p_previous->>'proof' or (parts[i]~*'hundreds' and parts[i]~*'billions' and parts[i]~*'53[[:space:]]*%')) then
            if proof_i<>0 then return null; end if;
            proof_i:=i;
        end if;
    end loop;
    if proof_i<3 then return null; end if;
    for i in proof_i+1..n loop
        if cta_i=0 and ((parts[i]=p_previous->>'cta') or parts[i]~*'15[ -]+minutes?') then cta_i:=i;
        elsif cta_i<>0 and sig_i=0 and (parts[i]=p_previous->>'signature' or parts[i]~*'(^|\n)Malik Murray([[:space:]]|$)') then sig_i:=i;
        elsif sig_i<>0 and opt_i=0 and (split_part(parts[i],E'\n',1)~*'(opt[ -]?out|no further emails|unsubscribe|no thanks)' or split_part(parts[i],E'\n',1)=p_previous->>'optout') then opt_i:=i; exit;
        end if;
    end loop;
    if cta_i=0 or sig_i<>cta_i+1 or opt_i<>sig_i+1 then return null; end if;
    offer_text:=coalesce(array_to_string(parts[proof_i+1:cta_i-1],E'\n\n'),'');
    -- Unknown paragraphs between proof and CTA might be company-specific.
    if not p_source and offer_text<>'' and offer_text is distinct from p_previous->>'offer'
        and offer_text <> 'I recently launched Level Up Solutions and am selecting three businesses for one custom automation each as I build my commercial portfolio.'||E'\n\n'||'No Charge and no ongoing commitment.'||E'\n\n'||'I’d simply ask for honest feedback and, if you’re satisfied with the results, a testimonial and a referral.'
        then return null; end if;
    opt_line:=split_part(parts[opt_i],E'\n',1);
    rest:=substring(parts[opt_i] from char_length(opt_line)+1);
    if opt_i<n then rest:=rest||E'\n\n'||array_to_string(parts[opt_i+1:n],E'\n\n'); end if;
    return jsonb_build_object('prefix',array_to_string(parts[1:proof_i-1],E'\n\n'),
        'proof',parts[proof_i],'offer',offer_text,'cta',parts[cta_i],'signature',parts[sig_i],
        'optout',opt_line,'suffix',rest,'use_shared_cta',false);
end;
$$;
-- Typed, bounded plain-text template. No placeholders or lost opt-out.
create function public.levelupos_sales_validate_email_template(p_template jsonb)
returns jsonb language plpgsql immutable security invoker set search_path=''
as $$
declare k text; v text; result jsonb := '{}'::jsonb;
begin
    if jsonb_typeof(p_template) is distinct from 'object'
        or jsonb_typeof(p_template->'use_shared_cta') is distinct from 'boolean' then
        raise exception 'Invalid shared template' using errcode='22023';
    end if;
    for k in select unnest(array['proof','offer','cta','signature','optout']) loop
        if jsonb_typeof(p_template->k) is distinct from 'string' then raise exception 'Invalid shared paragraph' using errcode='22023'; end if;
        v:=btrim(replace(p_template->>k,E'\r\n',E'\n'));
        if char_length(v) > (case when k='offer' then 2000 when k='proof' then 1200 else 600 end)
            or (k<>'offer' and v='') or (k<>'offer' and v~E'\n[[:blank:]]*\n')
            or (k='optout' and v~E'\n')
            or v~'\[[^]]+\]' or v~'[[:cntrl:]]' and replace(replace(v,E'\n',''),E'\t','')~'[[:cntrl:]]'
            then raise exception 'Invalid shared paragraph' using errcode='22023'; end if;
        result:=result||jsonb_build_object(k,v);
    end loop;
    if result->>'optout' !~* '(opt[ -]?out|no further emails|unsubscribe|no thanks)' then
        raise exception 'Keep an opt-out instruction' using errcode='22023';
    end if;
    return result||jsonb_build_object('use_shared_cta',p_template->'use_shared_cta');
end;
$$;
create function public.levelupos_sales_render_shared_email(p_body text,p_template jsonb,p_previous jsonb)
returns text language plpgsql immutable security invoker set search_path=''
as $$
declare s jsonb; rendered text;
begin
    s:=public.levelupos_sales_split_email(p_body,p_previous,false);
    if s is null then
        s:=public.levelupos_sales_split_email(p_body,p_template,false);
    end if;
    if s is null then return null; end if;
    rendered:=concat_ws(E'\n\n',s->>'prefix',p_template->>'proof',nullif(p_template->>'offer',''),
        case when (p_template->>'use_shared_cta')::boolean then p_template->>'cta' else s->>'cta' end,
        p_template->>'signature',p_template->>'optout')||coalesce(s->>'suffix','');
    if char_length(rendered)>5000 then return null; end if;
    return rendered;
end;
$$;

-- The application authenticates the caller first and supplies only that owner's
-- UUID. Service-only RPCs never accept a client-selected owner. Read-only
-- preview returns a token binding the complete eligible snapshot and template.
create function public.levelupos_sales_shared_email(p_owner uuid,p_template jsonb,p_expected_token text default null)
returns jsonb language plpgsql security invoker set search_path=''
as $$
declare
    t jsonb; old_t jsonb; rev integer; new_rev integer;
    token text; item record; original text; rendered text; eligible integer:=0;
    skipped integer:=0; changed integer:=0; samples jsonb:='[]'; skipped_names jsonb:='[]';
    pending jsonb:='[]'; row_item jsonb; affected integer;
begin
    if p_owner is null then raise exception 'Owner required' using errcode='22023'; end if;
    t:=public.levelupos_sales_validate_email_template(p_template);
    perform pg_advisory_xact_lock(hashtextextended(p_owner::text,835231));
    select template,revision into old_t,rev from public.levelupos_sales_email_templates where user_id=p_owner;
    new_rev:=coalesce(rev,0)+1;
    token:=md5(t::text||':'||coalesce(rev,0)::text);
    for item in select id,title,version,draft,suggestions
        from public.levelupos_sales_prospects lead
        where user_id=p_owner and stage='new' and approved_at is null and replied_at is null
          and jsonb_array_length(touches)=0
          and not exists(select 1 from public.levelupos_gmail_deliveries d where d.user_id=p_owner and d.prospect_id=lead.id)
        order by id for update
    loop
        token:=md5(token||item.id::text||':'||item.version::text||':'||md5(item.draft::text||item.suggestions::text));
        eligible:=eligible+1;
        original:=case when item.draft->>'channel'='email' then item.draft->>'body' else item.suggestions->>'email_body' end;
        rendered:=public.levelupos_sales_render_shared_email(original,t,old_t);
        if rendered is null then
            skipped:=skipped+1;
            if jsonb_array_length(skipped_names)<20 then skipped_names:=skipped_names||jsonb_build_array(item.title); end if;
            continue;
        end if;
        changed:=changed+1;
        pending:=pending||jsonb_build_array(jsonb_build_object('id',item.id,'version',item.version,'body',rendered));
        if jsonb_array_length(samples)<3 then
            samples:=samples||jsonb_build_array(jsonb_build_object('title',item.title,'before',original,'after',rendered));
        end if;
    end loop;
    if p_expected_token is null then
        return jsonb_build_object('token',token,'eligible',eligible,'changed',changed,'skipped',skipped,'skipped_names',skipped_names,'samples',samples);
    end if;
    if p_expected_token<>token then raise exception 'Drafts or template changed; preview again' using errcode='40001'; end if;
    for row_item in select value from jsonb_array_elements(pending) loop
        update public.levelupos_sales_prospects
        set suggestions=(suggestions-'email_template_review_required')||jsonb_build_object('email_body',row_item->>'body','email_template_revision',new_rev),
            draft=case when draft->>'channel'='email' then jsonb_set(draft,'{body}',to_jsonb(row_item->>'body')) else draft end,
            version=version+1,updated_at=now()
        where user_id=p_owner and id=(row_item->>'id')::uuid and version=(row_item->>'version')::integer
            and stage='new' and approved_at is null and replied_at is null and jsonb_array_length(touches)=0
            and not exists(select 1 from public.levelupos_gmail_deliveries d where d.user_id=p_owner and d.prospect_id=(row_item->>'id')::uuid);
        get diagnostics affected=row_count;
        if affected<>1 then raise exception 'Draft changed; preview again' using errcode='40001'; end if;
    end loop;
    insert into public.levelupos_sales_email_templates(user_id,template,revision) values(p_owner,t,new_rev)
      on conflict(user_id) do update set template=excluded.template,revision=excluded.revision,updated_at=now();
    return jsonb_build_object('eligible',eligible,'changed',changed,'skipped',skipped,'skipped_names',skipped_names,'revision',new_rev);
end;
$$;

-- One integration point for imports, the native runner and the external
-- research RPC. Existing approvals, drafts and notes are never altered here.
create function public.levelupos_sales_template_on_insert()
returns trigger language plpgsql security invoker set search_path=''
as $$
declare t jsonb; rev integer; original text; rendered text;
begin
    if new.stage<>'new' or new.approved_at is not null or new.replied_at is not null or jsonb_array_length(new.touches)<>0 then return new; end if;
    perform pg_advisory_xact_lock(hashtextextended(new.user_id::text,835231));
    select template,revision into t,rev from public.levelupos_sales_email_templates where user_id=new.user_id;
    if t is null then return new; end if;
    original:=case when new.draft->>'channel'='email' then new.draft->>'body' else new.suggestions->>'email_body' end;
    rendered:=public.levelupos_sales_render_shared_email(original,t,t);
    if rendered is null then
        new.suggestions:=(new.suggestions-'email_template_revision')||jsonb_build_object('email_template_review_required',true);
        return new;
    end if;
    new.suggestions:=(new.suggestions-'email_template_review_required')||jsonb_build_object('email_body',rendered,'email_template_revision',rev);
    if new.draft->>'channel'='email' then new.draft:=jsonb_set(new.draft,'{body}',to_jsonb(rendered)); end if;
    return new;
end;
$$;
create trigger levelupos_sales_template_insert before insert on public.levelupos_sales_prospects
for each row execute function public.levelupos_sales_template_on_insert();
revoke all on function public.levelupos_sales_split_email(text,jsonb,boolean),
    public.levelupos_sales_validate_email_template(jsonb),
    public.levelupos_sales_render_shared_email(text,jsonb,jsonb),
    public.levelupos_sales_shared_email(uuid,jsonb,text),public.levelupos_sales_template_on_insert()
from public,anon,authenticated,service_role;
grant execute on function public.levelupos_sales_split_email(text,jsonb,boolean),
    public.levelupos_sales_render_shared_email(text,jsonb,jsonb) to authenticated,service_role;
grant execute on function public.levelupos_sales_validate_email_template(jsonb),
    public.levelupos_sales_shared_email(uuid,jsonb,text) to service_role;
-- Trigger is not directly callable as a normal RPC.
grant execute on function public.levelupos_sales_template_on_insert() to authenticated,service_role;
commit;
