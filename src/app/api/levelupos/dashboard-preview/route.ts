import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth/getAuthenticatedUser';
import { resolveAccessTierForUser } from '@/lib/access/getUserAccess';
import { readMarketPreview } from '@/lib/levelupos/market-agent-server';
import { readContractPreview } from '@/lib/levelupos/contracts-server';
import { readFundingPreview } from '@/lib/levelupos/funding-server';
import { readFinancePreview } from '@/lib/levelupos/finance-agent-server';
import { readCareerWatch } from '@/lib/levelupos/career-watch-server';
import type { DashboardPreview, SalesPreview } from '@/lib/levelupos/dashboard-preview';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
const json = (value: unknown, status = 200) => NextResponse.json(value, { status, headers: { 'Cache-Control': 'private, no-store' } });

export async function GET(request: NextRequest) {
    try {
        const auth = await getAuthenticatedUser(request);
        if (!auth) return json({ error: 'Sign in to view agent previews.' }, 401);
        if (await resolveAccessTierForUser(auth.user, auth.supabase) !== 'full') return json({ error: 'Full access required.' }, 403);
        const { user, supabase } = auth;
        const readSales = async (): Promise<SalesPreview> => {
            const [newLeads, run] = await Promise.all([
                supabase.from('levelupos_sales_prospects').select('title,fit,rank', { count: 'exact' })
                    .eq('user_id', user.id).eq('stage', 'new')
                    .order('created_at', { ascending: false }).order('rank').order('id').limit(3),
                supabase.from('levelupos_sales_research_runs').select('run_date,mode,status,inserted_count,target_count,candidate_count')
                    .eq('user_id', user.id).order('run_date', { ascending: false }).limit(1).maybeSingle(),
            ]);
            if (newLeads.error || run.error || newLeads.count === null) throw new Error('Sales preview unavailable.');
            return { newCount: newLeads.count, latest: run.data, leads: newLeads.data ?? [] };
        };
        // One unavailable agent must not hide the other or the rest of the dashboard.
        const [sales, career, finance, funding, contracts, markets, replies] = await Promise.allSettled([readSales(), readCareerWatch(supabase, user.id, 3), readFinancePreview(supabase, user.id), readFundingPreview(supabase,user.id), readContractPreview(supabase,user.id), readMarketPreview(supabase,user.id),
            supabase.from('levelupos_agent_questions').select('id,scope,answered_at')
                .eq('user_id',user.id).order('created_at',{ascending:false}).limit(50)
        ]);
        const result: DashboardPreview = {
            sales: sales.status === 'fulfilled' ? sales.value : null,
            career: career.status === 'fulfilled' ? career.value : null,
            finance: finance.status === 'fulfilled' ? finance.value : null,
            financeUnavailable: finance.status === 'rejected',
            funding: funding.status === 'fulfilled' ? funding.value : null,
            contracts: contracts.status === 'fulfilled' ? contracts.value : null,
            markets: markets.status === 'fulfilled' ? markets.value : null,
        };
        return json({ ...result, owner:user.id, replies:replies.status==='fulfilled' ? replies.value.data : null });
    } catch { return json({ error: 'Agent previews unavailable.' }, 503); }
}

