import { createClient } from '@supabase/supabase-js';
import { isWebPushConfigured, sendWebPushNotification, type WebPushSubscriptionJson } from './webPushServer';
import { validScope } from '@/lib/levelupos/agent-context';

export function pushAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
    key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key || !isWebPushConfigured()) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}
export function validDevice(sub: WebPushSubscriptionJson) {
  try {
    const u = new URL(sub.endpoint);
    return (
      u.protocol === 'https:' &&
      !u.username &&
      !u.password &&
      !u.port &&
      sub.endpoint.length < 4096 &&
      (['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com'].includes(
        u.hostname,
      ) ||
        u.hostname.endsWith('.notify.windows.com') ||
        u.hostname.endsWith('.push.apple.com')) &&
      /^[a-zA-Z0-9_-]{87}$/.test(sub.keys.p256dh) &&
      /^[a-zA-Z0-9_-]{22}$/.test(sub.keys.auth)
    );
  } catch {
    return false;
  }
}
export async function notifyDevice(sub: WebPushSubscriptionJson, scope?: string, eventId?:string) {
  if (!validDevice(sub) || (scope && scope !== 'cost' && !validScope(scope))) return { ok: false as const, statusCode: 410 };
  if (scope === 'cost') {
    return sendWebPushNotification(sub, {
      title:'LevelUp · Cost & Usage', body:eventId?.startsWith('cost:daily:')?'Your 9 PM cost report is ready. Open to review.':eventId?.startsWith('cost:payment:')?'New service payment recorded. Open to review.':eventId?.startsWith('cost:unexpected:')?'Unexpected API spending detected. Open to review.':'New cost report or API spending alert. Open to review.',
      data:{kind:'agent',scope:'cost',url:'/levelupos/performance?days=1'},
    });
  }
  return sendWebPushNotification(sub, {
    title: 'LevelUp · Agent inbox',
    body: scope ? 'You have a new agent update.' : 'Test received. Agent notifications are on.',
    data: { kind: 'agent', scope: scope || 'test', url: '/levelupos/ask' + (scope ? '?agent=' + scope : '') },
  });
}
