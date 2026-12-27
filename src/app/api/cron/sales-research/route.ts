import { NextRequest, NextResponse } from 'next/server';
import { authorizeCronRequest, isCronConfigured } from '@/lib/cron/authorizeCronRequest';
import { runDailyResearch } from '@/lib/levelupos/sales-research-runner';

export const runtime = 'nodejs';
export const maxDuration = 300;
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store' };

export async function GET(request: NextRequest) {
    if (!isCronConfigured()) return NextResponse.json({ error: 'Cron secret not configured.' }, { status: 503, headers });
    if (!authorizeCronRequest(request)) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401, headers });
    try {
        const result = await runDailyResearch('scheduled');
        return NextResponse.json(result, { status: !result.skipped && result.run.status === 'failed' ? 502 : 200, headers });
    } catch {
        return NextResponse.json({ error: 'Sales research did not complete. Check migration, owner and run history.' }, { status: 503, headers });
    }
}
