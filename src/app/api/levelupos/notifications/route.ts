import { type NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth/getAuthenticatedUser';
import { resolveAccessTierForUser } from '@/lib/access/getUserAccess';
import { pushAdmin, validDevice, notifyDevice } from '@/lib/push/agentPush';
import { validScope } from '@/lib/levelupos/agent-context';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const reply = (value: unknown, status = 200) =>
  NextResponse.json(value, { status, headers: { 'Cache-Control': 'private, no-store' } });
export async function POST(request: NextRequest) {
  if (!request.headers.get('content-type')?.startsWith('application/json')) return reply({}, 415);
  const auth = await getAuthenticatedUser(request);
  if (!auth) return reply({}, 401);
  const { user, supabase } = auth;
  if ((await resolveAccessTierForUser(user, supabase)) !== 'full') return reply({}, 403);
  const body = await request.json().catch(() => null);
  if (!body || body.owner !== user.id) return reply({}, 400);
  const { action, ids = [], agent = null, silence = null, subscription } = body;
  if (action === 'state') {
    const { data, error } = await supabase
      .from('agent_inbox_state')
      .select('seen,muted')
      .eq('user_id', user.id)
      .maybeSingle();
    return error ? reply({}, 500) : reply(data ?? { seen: [], muted: [] });
  }
  if (action === 'change') {
    if (
      !Array.isArray(ids) ||
      ids.length > 100 ||
      ids.some((id) => typeof id !== 'string' || id.length > 80) ||
      (agent !== null && (!validScope(agent) || typeof silence !== 'boolean'))
    )
      return reply({}, 400);
    const { error } = await supabase.rpc('change_agent_inbox', { ids, agent, silence });
    return reply({}, error ? 500 : 200);
  }
  const db = pushAdmin();
  if (!db) return reply({ message: 'Push is not configured on this server.' }, 503);
  const endpoint = subscription?.endpoint;
  if (action === 'status' && !endpoint) return reply({ enabled: false });
  if (!validDevice(subscription)) return reply({ message: 'Unsupported push subscription.' }, 400);
  const devices = () => db.from('agent_push_devices');
  if (action === 'enable') {
    const { error } = await devices().upsert(
      { user_id: user.id, endpoint, subscription },
      { onConflict: 'endpoint' },
    );
    return reply({ enabled: !error }, error ? 500 : 200);
  }
  if (action === 'disable') {
    const { error } = await devices().delete().eq('user_id', user.id).eq('endpoint', endpoint);
    return reply({ enabled: false }, error ? 500 : 200);
  }
  if (action === 'status') {
    const { data, error } = await devices()
      .select('id')
      .eq('user_id', user.id)
      .eq('endpoint', endpoint)
      .maybeSingle();
    return reply({ enabled: !!data }, error ? 500 : 200);
  }
  if (action === 'test') {
    const { data, error } = await devices()
      .update({ tested_at: new Date().toISOString() })
      .eq('user_id', user.id)
      .eq('endpoint', endpoint)
      .or('tested_at.is.null,tested_at.lt.' + new Date(Date.now() - 30000).toISOString())
      .select('subscription')
      .maybeSingle();
    if (error || !data) return reply({ message: 'Wait 30 seconds before retrying.' }, 429);
    const result = await notifyDevice(data.subscription);
    return result.ok
      ? reply({ enabled: true })
      : reply({ message: 'Delivery failed. Turn push off and on again.' }, 502);
  }
  return reply({}, 400);
}
