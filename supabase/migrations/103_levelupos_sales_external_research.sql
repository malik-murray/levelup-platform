-- Allow the user-authorized ChatGPT scheduled task to share the same daily claim,
-- transaction and deduplication as the native Vercel research worker.
begin;
alter table public.levelupos_sales_research_runs drop constraint levelupos_sales_research_runs_mode_check;
alter table public.levelupos_sales_research_runs add constraint levelupos_sales_research_runs_mode_check check (mode in ('scheduled','preview','external'));
commit;
