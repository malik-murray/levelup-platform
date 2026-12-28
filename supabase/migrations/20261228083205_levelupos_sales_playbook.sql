-- Per-user deal planning, protected by the existing prospect RLS policies.
-- Apply after 103 in a preview database before production.
begin;
alter table public.levelupos_sales_prospects
    add column deal_plan jsonb check (
        deal_plan is null or (jsonb_typeof(deal_plan) = 'object' and octet_length(deal_plan::text) <= 64000)
    );
grant update (deal_plan) on public.levelupos_sales_prospects to authenticated;
commit;

