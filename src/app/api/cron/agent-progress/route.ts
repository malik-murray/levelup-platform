import { NextRequest, NextResponse } from 'next/server';
import { getServiceRoleSupabase } from '@/lib/auth/getAuthenticatedUser';
import { authorizeCronRequest, isCronConfigured } from '@/lib/cron/authorizeCronRequest';
export async function GET(request: NextRequest) {
  if (!isCronConfigured() || !authorizeCronRequest(request)) return new NextResponse(null, { status: 401 });
  const { error } = await getServiceRoleSupabase().rpc('levelupos_daily_progress');
  return NextResponse.json(
    { ok: !error },
    { status: error ? 503 : 200, headers: { 'Cache-Control': 'no-store' } },
  );
}
