import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth/getAuthenticatedUser';
import { researchStatusFor, RESEARCH_RUNS_TABLE, runDailyResearch } from '@/lib/levelupos/sales-research-runner';

export const runtime = 'nodejs';
export const maxDuration = 300;
export const dynamic = 'force-dynamic';
function json(value: unknown, status = 200) { return NextResponse.json(value, { status, headers: { 'Cache-Control': 'private, no-store' } }); }

export async function GET(request: NextRequest) {
    try {
        const auth = await getAuthenticatedUser(request);
        if (!auth) return json({ error: 'Sign in to view research.' }, 401);
        const config = researchStatusFor(auth.user.id);
        const { data, error } = await auth.supabase.from(RESEARCH_RUNS_TABLE).select(
            'id,run_date,mode,status,started_at,finished_at,target_count,candidate_count,qualified_count,rejected_count,duplicate_count,inserted_count,batches_total,batches_failed,search_calls,input_tokens,output_tokens,error_code',
        ).eq('user_id', auth.user.id).order('run_date', { ascending: false }).limit(7);
        if (error) return json({ ...config, databaseReady: false, runs: [] });
        return json({ ...config, databaseReady: true, runs: data ?? [] });
    } catch { return json({ error: 'Research status unavailable.' }, 503); }
}

// Explicit preview-only paid smoke test for the configured owner. Never
// accepts another user ID, custom model, arbitrary prompt, or production mode.
export async function POST(request: NextRequest) {
    try {
        const origin = request.headers.get('origin');
        if (!origin || origin !== request.nextUrl.origin) return json({ error: 'Cross-origin requests are not allowed.' }, 403);
        if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json')
            return json({ error: 'Expected application/json.' }, 415);
        const auth = await getAuthenticatedUser(request);
        if (!auth) return json({ error: 'Sign in to test research.' }, 401);
        if (!researchStatusFor(auth.user.id).preview) return json({ error: 'Preview research is not configured for this account.' }, 403);
        return json(await runDailyResearch('preview'));
    } catch { return json({ error: 'Research test did not complete. Check isolated database configuration and run history.' }, 503); }
}
