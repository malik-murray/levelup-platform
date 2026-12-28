create function public.levelupos_chief_save_priorities(p_request uuid,p_items jsonb) returns integer
language plpgsql security invoker set search_path='' as $$
declare owner_id uuid:=auth.uid(); item jsonb; n integer:=0; matches uuid[]; task_id uuid; title_text text; due_date_value date; scope_text text;
begin
 if owner_id is null or p_request is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items) not between 1 and 5 then raise exception 'Invalid priority request'; end if;
 perform pg_advisory_xact_lock(hashtextextended(owner_id::text||':chief-priorities',0));
 for item in select value from jsonb_array_elements(p_items) loop
  title_text:=trim(item->>'title'); due_date_value:=(item->>'due')::date; scope_text:=coalesce(item->>'scope','personal');
  if title_text is null or char_length(title_text) not between 1 and 250 or scope_text not in ('personal','sales','career','finance','funding','contracting','markets') then raise exception 'Invalid priority'; end if;
  select array_agg(id) into matches from public.levelupos_chief_tasks where user_id=owner_id and not completed and lower(title)=lower(title_text);
  if coalesce(cardinality(matches),0)>1 then raise exception 'Ambiguous existing task'; end if;
  if cardinality(matches)=1 then
   update public.levelupos_chief_tasks set priority='high',due_date=coalesce(due_date_value,due_date),version=version+1
   where user_id=owner_id and id=matches[1] and (priority<>'high' or (due_date_value is not null and due_date is distinct from due_date_value));
  else
   task_id:=md5(p_request::text||':'||n::text)::uuid;
   insert into public.levelupos_chief_tasks(user_id,id,title,scope,due_date,priority) values(owner_id,task_id,title_text,scope_text,due_date_value,'high');
  end if;
  n:=n+1;
 end loop;
 return n;
end $$;
revoke all on function public.levelupos_chief_save_priorities(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.levelupos_chief_save_priorities(uuid,jsonb) to authenticated;
