import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth/getAuthenticatedUser';
import { dayOffset, isPrepId, salesClock, type PreparationState } from '@/lib/levelupos/sales-plan';

export const dynamic = 'force-dynamic';
const table = 'levelupos_sales_plan_tasks';
const paidTable = 'levelupos_sales_paid_clients';
const json = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });

export async function GET(request: NextRequest) {
  try {
    const auth = await getAuthenticatedUser(request);
    if (!auth) return json({ error: 'Sign in to view your plan.' }, 401);
    const day = salesClock(new Date()).day;
    const { data, error } = await auth.supabase.from(table).select('day, task, done')
      .eq('user_id', auth.user.id).gte('day', dayOffset(day, -6)).lte('day', day);
    if (error) return json({ error: 'Preparation history is unavailable. Try again after database setup.' }, 503);
    const tasks: PreparationState = {};
    const history: Record<string, number> = {};
    for (const row of data ?? []) {
      if (!isPrepId(row.task)) continue;
      if (row.day === day) tasks[row.task] = row.done === true;
      if (row.done === true) history[row.day] = (history[row.day] ?? 0) + 1;
    }
    const paid = await auth.supabase.from(paidTable).select('prospect_id')
      .eq('user_id', auth.user.id).eq('confirmed', true);
    if (paid.error) return json({ error: 'Paid-client history unavailable. Try again after database setup.' }, 503);
    return json({ day, tasks, history, paidClients: (paid.data ?? []).map(row => row.prospect_id) });
  } catch { return json({ error: 'Unable to load your plan.' }, 500); }
}

export async function PATCH(request: NextRequest) {
  try {
    const origin = request.headers.get('origin');
    if (origin && origin !== request.nextUrl.origin) return json({ error: 'Cross-origin request.' }, 403);
    if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json')
      return json({ error: 'Expected JSON.' }, 415);
    const auth = await getAuthenticatedUser(request);
    if (!auth) return json({ error: 'Sign in to update your plan.' }, 401);
    const reader = request.body?.getReader();
    if (!reader) return json({ error: 'Missing task.' }, 400);
    const decoder = new TextDecoder();
    let raw = '', bytes = 0;
    try {
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        bytes += chunk.value.byteLength;
        if (bytes > 1024) { await reader.cancel(); return json({ error: 'Request too large.' }, 413); }
        raw += decoder.decode(chunk.value, { stream: true });
      }
      raw += decoder.decode();
    } finally { reader.releaseLock(); }
    let input;
    try { input = JSON.parse(raw); } catch { return json({ error: 'Invalid JSON.' }, 400); }
    if (input?.kind === 'payment') {
      if (typeof input.prospectId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.prospectId) || typeof input.confirmed !== 'boolean')
        return json({ error: 'Invalid client confirmation.' }, 400);
      const prospect = await auth.supabase.from('levelupos_sales_prospects').select('id')
        .eq('user_id', auth.user.id).eq('id', input.prospectId).eq('stage', 'won').maybeSingle();
      if (prospect.error) return json({ error: 'Could not check CRM client.' }, 503);
      if (!prospect.data) return json({ error: 'Select a won client from your CRM.' }, 404);
      const result = await auth.supabase.from(paidTable).upsert({
        user_id: auth.user.id, prospect_id: input.prospectId, confirmed: input.confirmed,
      }, { onConflict: 'user_id,prospect_id' });
      if (result.error) return json({ error: 'Could not save client confirmation.' }, 503);
      return json({ prospectId: input.prospectId, confirmed: input.confirmed });
    }
    if (!input || !isPrepId(input.task) || typeof input.done !== 'boolean')
      return json({ error: 'Invalid preparation task.' }, 400);
    const day = salesClock(new Date()).day;
    if (input.day !== day) return json({ error: 'The day changed. Refresh your plan.' }, 409);
    const { error } = await auth.supabase.from(table).upsert(
      { user_id: auth.user.id, day, task: input.task, done: input.done },
      { onConflict: 'user_id,day,task' },
    );
    if (error) return json({ error: 'Could not save preparation progress.' }, 503);
    return json({ day, task: input.task, done: input.done });
  } catch { return json({ error: 'Unable to update your plan.' }, 500); }
}
