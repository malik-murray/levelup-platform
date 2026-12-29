import { NextRequest, NextResponse } from 'next/server';
import { authorizeCronRequest } from '@/lib/cron/authorizeCronRequest';
import { getServiceRoleSupabase } from '@/lib/auth/getAuthenticatedUser';
import { localQueue, processWorkout } from '@/lib/levelupos/workout-worker';
export const maxDuration = 200;
export async function GET(request: NextRequest) {
  if (!authorizeCronRequest(request)) return new NextResponse(null, { status: 401 });
  if (!localQueue()) return new NextResponse(null, { status: 204 });
  try {
    const status = await processWorkout(getServiceRoleSupabase());
    return NextResponse.json(
      { status },
      { status: status === 'failed' ? 502 : 200, headers: { 'Cache-Control': 'no-store' } },
    );
  } catch {
    return new NextResponse(null, { status: 503 });
  }
}
