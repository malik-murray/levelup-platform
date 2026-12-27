-- Remove privileges inherited from Supabase's project-wide default grants.
-- Preserve the explicit authenticated INSERT/UPDATE column grants from 101.
begin;
revoke delete, truncate, references, trigger on public.levelupos_sales_prospects from authenticated, service_role;
revoke delete, truncate, references, trigger on public.levelupos_sales_research_runs from service_role;
commit;
