-- Private, owner-scoped Chief conversation history and explicit memory notes.
create table public.levelupos_chief_memory_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default true
);
create table public.levelupos_chief_memory (
  user_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null,
  kind text not null check (kind in ('turn','note')),
  message text not null check (length(message) between 1 and 1500),
  reply text check (length(reply) <= 8000),
  context jsonb not null default '{}'::jsonb check (jsonb_typeof(context)='object' and octet_length(context::text)<=1000),
  created_at timestamptz not null default now(),
  primary key (user_id,id),
  check ((kind='turn' and reply is not null) or (kind='note' and reply is null and length(message)<=1000))
);
create index levelupos_chief_memory_recent_idx on public.levelupos_chief_memory(user_id,kind,created_at desc,id desc);
alter table public.levelupos_chief_memory_settings enable row level security;
alter table public.levelupos_chief_memory enable row level security;
revoke all on public.levelupos_chief_memory_settings, public.levelupos_chief_memory from public, anon, authenticated;
grant select,insert on public.levelupos_chief_memory_settings to authenticated;
grant update(enabled) on public.levelupos_chief_memory_settings to authenticated;
grant select,delete on public.levelupos_chief_memory to authenticated;
grant insert(user_id,id,kind,message,reply,context) on public.levelupos_chief_memory to authenticated;
create policy chief_memory_settings_select on public.levelupos_chief_memory_settings for select to authenticated using ((select auth.uid())=user_id);
create policy chief_memory_settings_insert on public.levelupos_chief_memory_settings for insert to authenticated with check ((select auth.uid())=user_id);
create policy chief_memory_settings_update on public.levelupos_chief_memory_settings for update to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
create policy chief_memory_select on public.levelupos_chief_memory for select to authenticated using ((select auth.uid())=user_id);
create policy chief_memory_delete on public.levelupos_chief_memory for delete to authenticated using ((select auth.uid())=user_id);
create policy chief_memory_insert on public.levelupos_chief_memory for insert to authenticated with check ((select auth.uid())=user_id and not exists (select 1 from public.levelupos_chief_memory_settings s where s.user_id=(select auth.uid()) and not s.enabled));
-- Bound history to the latest 100 conversational turns. Explicit notes are never silently removed.
create function public.levelupos_chief_memory_bound() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if new.kind='turn' then
    delete from public.levelupos_chief_memory m where m.user_id=new.user_id and m.kind='turn' and m.id in (
      select prior.id from public.levelupos_chief_memory prior where prior.user_id=new.user_id and prior.kind='turn' order by prior.created_at desc,prior.id desc offset 100
    );
  elsif (select count(*) from public.levelupos_chief_memory m where m.user_id=new.user_id and m.kind='note')>50 then
    raise exception 'Memory note limit reached' using errcode='23514';
  end if;
  return new;
end;$$;
revoke all on function public.levelupos_chief_memory_bound() from public,anon,authenticated;
create trigger levelupos_chief_memory_bound after insert on public.levelupos_chief_memory for each row execute function public.levelupos_chief_memory_bound();
