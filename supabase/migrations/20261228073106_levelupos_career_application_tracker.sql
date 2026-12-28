create table public.levelupos_career_applications (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 title text not null check(char_length(btrim(title)) between 1 and 180),
 agency text not null default '' check(char_length(agency)<=180),
 announcement text not null default '' check(char_length(announcement)<=150),
 usajobs_id text check(usajobs_id ~ '^[0-9]{7,12}$'),
 stage text not null check(stage in ('considering','applied','eligible','referred','interview_scheduled','interviewed','offer','hired','not_referred','rejected','withdrawn')),
 applied_on date,
 status_date date not null default current_date,
 followup_on date,
 interview_on date,
 evidence text not null default '' check(char_length(evidence)<=3000),
 notes text not null default '' check(char_length(notes)<=2000),
 history jsonb not null default '[]'::jsonb,
 version integer not null default 0,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create unique index levelupos_application_job_unique on public.levelupos_career_applications(user_id,usajobs_id) where usajobs_id is not null;
create index levelupos_application_owner_updated on public.levelupos_career_applications(user_id,updated_at desc);
create index levelupos_application_followup on public.levelupos_career_applications(user_id,followup_on) where followup_on is not null;
alter table public.levelupos_career_applications enable row level security;
revoke all on public.levelupos_career_applications from public,anon,authenticated;
grant select on public.levelupos_career_applications to authenticated;
grant insert(title,agency,announcement,usajobs_id,stage,applied_on,status_date,followup_on,interview_on,evidence,notes) on public.levelupos_career_applications to authenticated;
grant update(title,agency,announcement,usajobs_id,stage,applied_on,status_date,followup_on,interview_on,evidence,notes) on public.levelupos_career_applications to authenticated;
grant all on public.levelupos_career_applications to service_role;
create policy levelupos_application_owner_read on public.levelupos_career_applications for select to authenticated using ((select auth.uid())=user_id);
create policy levelupos_application_owner_insert on public.levelupos_career_applications for insert to authenticated with check ((select auth.uid())=user_id);
create policy levelupos_application_owner_update on public.levelupos_career_applications for update to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
create function public.levelupos_career_application_history() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='INSERT' then
  new.history:=jsonb_build_array(jsonb_build_object('stage',new.stage,'date',new.status_date,'evidence',new.evidence,'logged_at',now()));
  new.version:=0;
 else
  new.history:=old.history;
  new.version:=old.version+1;
  if new.stage is distinct from old.stage or new.status_date is distinct from old.status_date or new.evidence is distinct from old.evidence then
   new.history:=old.history||jsonb_build_array(jsonb_build_object('stage',new.stage,'date',new.status_date,'evidence',new.evidence,'logged_at',now()));
  end if;
 end if;
 new.updated_at:=now();
 return new;
end
$$;
revoke all on function public.levelupos_career_application_history() from public,anon,authenticated;
create trigger levelupos_application_history before insert or update on public.levelupos_career_applications for each row execute function public.levelupos_career_application_history();
