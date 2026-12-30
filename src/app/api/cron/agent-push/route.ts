import { runCostMonitor } from '@/lib/levelupos/cost-server';
import { getServiceRoleSupabase } from '@/lib/auth/getAuthenticatedUser';
import { type NextRequest, NextResponse } from 'next/server';
import { authorizeCronRequest, isCronConfigured } from '@/lib/cron/authorizeCronRequest';
import { pushAdmin, notifyDevice } from '@/lib/push/agentPush';
export const runtime = 'nodejs';
export const maxDuration = 120;
export const dynamic = 'force-dynamic';
export async function GET(request: NextRequest) {
  if (!isCronConfigured() || !authorizeCronRequest(request)) return new NextResponse(null, { status: 401 });
  let costMonitoring = false;
  try {
    const result = await runCostMonitor(getServiceRoleSupabase());
    costMonitoring = !result.syncFailed;
  } catch { console.warn('Cost monitor unavailable'); }
  const db = pushAdmin();
  if (!db) return NextResponse.json({costMonitoring, pushConfigured:false}, { status: costMonitoring ? 200 : 503 });
  const { data, error } = await db.rpc('claim_agent_push');
  if (error) return new NextResponse(null, { status: 500 });
  let accepted = 0;
  for (let i = 0; i < data.length; i += 10) {
    await Promise.all(
      data
        .slice(i, i + 10)
        .map(
          async (job: {
            device_id: string;
            event_id: string;
            scope: string;
            subscription: Parameters<typeof notifyDevice>[0];
          }) => {
            const result = await notifyDevice(job.subscription, job.scope, job.event_id);
            if (result.ok) {
              accepted++;
              await db
                .from('agent_push_queue')
                .update({ available_at: null })
                .eq('device_id', job.device_id)
                .eq('event_id', job.event_id)
                .throwOnError();
            } else if (result.statusCode === 410 || result.statusCode === 404) {
              await db.from('agent_push_devices').delete().eq('id', job.device_id).throwOnError();
            }
          },
        ),
    );
  }
  return NextResponse.json({ claimed: data.length, accepted, costMonitoring });
}
