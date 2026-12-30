create table public.fitness_daily_wellness_logs (
  user_id uuid not null references auth.users(id) on delete cascade,
  log_date date not null,
  basketball_minutes integer check (basketball_minutes between 0 and 1440),
  mobility_minutes integer check (mobility_minutes between 0 and 1440),
  recovery_minutes integer check (recovery_minutes between 0 and 1440),
  supplement_notes text check (char_length(supplement_notes) <= 1000),
  recovery_notes text check (char_length(recovery_notes) <= 1000),
  updated_at timestamptz not null default now(),
  primary key (user_id,log_date)
);
alter table public.fitness_daily_wellness_logs enable row level security;
revoke all on public.fitness_daily_wellness_logs from public, anon, authenticated;
grant select, insert, update, delete on public.fitness_daily_wellness_logs to authenticated;
create policy "wellness owner read" on public.fitness_daily_wellness_logs for select to authenticated using ((select auth.uid())=user_id);
create policy "wellness owner insert" on public.fitness_daily_wellness_logs for insert to authenticated with check ((select auth.uid())=user_id);
create policy "wellness owner update" on public.fitness_daily_wellness_logs for update to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
create policy "wellness owner delete" on public.fitness_daily_wellness_logs for delete to authenticated using ((select auth.uid())=user_id);