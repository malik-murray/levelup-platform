import { localQueue } from '@/lib/levelupos/workout-worker';
import { resolveAccessTierForUser } from '@/lib/access/getUserAccess';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { workoutEvents } from '@/lib/levelupos/usage-server';
import { getAuthenticatedUser, getServiceRoleSupabase } from '@/lib/auth/getAuthenticatedUser';
import { agentBackend, AgentBackendError } from '@/lib/levelupos/client';

export const runtime = 'nodejs';
export const maxDuration = 15;
const submission = z
  .object({
    message: z.string().trim().min(10).max(2000),
    request_id: z.string().uuid(),
  })
  .strict();

function failure(error: unknown) {
  return NextResponse.json(
    { error: error instanceof AgentBackendError ? error.message : 'Unable to process agent request.' },
    { status: error instanceof AgentBackendError ? error.status : 500 },
  );
}

export async function GET(request: NextRequest) {
  try {
    const auth = await getAuthenticatedUser(request);
    if (!auth) return NextResponse.json({ error: 'Sign in to view your runs.' }, { status: 401 });
    if ((await resolveAccessTierForUser(auth.user, auth.supabase)) !== 'full')
      return NextResponse.json({ error: 'Full access required.' }, { status: 403 });
    let result;
    if (localQueue()) {
      const runs = await auth.supabase
        .from('levelupos_workout_jobs')
        .select('id,status,request,output,error,created_at')
        .eq('user_id', auth.user.id)
        .order('created_at', { ascending: false })
        .limit(20);
      if (runs.error) throw new AgentBackendError(503, 'Workout queue unavailable.');
      result = { jobs: runs.data.map((row) => ({ ...row, created_at: Date.parse(row.created_at) / 1000 })) };
    } else {
      const health = await agentBackend('health');
      if (!health.ready || health.execution_mode !== 'local' || health.paid_ai !== false)
        throw new AgentBackendError(503, 'Local-only agent backend is not ready.');
      // Never accept a caller-supplied user ID or arbitrary upstream path.
      result = await agentBackend(`jobs?user_id=${encodeURIComponent(auth.user.id)}`);
      try {
        const saved = await auth.supabase.from('levelupos_workout_jobs')
          .select('id,status,request,output,error,created_at').eq('user_id', auth.user.id)
          .order('created_at',{ascending:false}).limit(20);
        if (saved.error) throw new Error('Prior history unavailable');
        const existing: Array<{id:string;created_at:number}> = Array.isArray(result.jobs) ? result.jobs : [];
        const merged = [...existing,...saved.data.map(row=>({...row, created_at:Date.parse(row.created_at)/1000}))];
        result.jobs = [...new Map(merged.map(row=>[row.id,row] as const)).values()].sort((a,b)=>b.created_at-a.created_at).slice(0,20);
      } catch { console.warn('Prior local workout history unavailable'); }
      const events = workoutEvents(auth.user.id, result.usage);
      if (events.length) {
        try {
          const saved = await getServiceRoleSupabase()
            .from('levelupos_agent_usage')
            .upsert(events, { onConflict: 'user_id,agent,event_key', ignoreDuplicates: true });
          if (saved.error) console.warn('Workout usage sync unavailable');
        } catch {
          console.warn('Workout usage sync unavailable');
        }
      }
    }
    let shortOption = false;
    try {
      const recent = await auth.supabase
        .from('levelupos_agent_progress')
        .select('activity,results')
        .eq('user_id', auth.user.id)
        .eq('agent', 'workout')
        .order('day', { ascending: false })
        .limit(1)
        .maybeSingle();
      shortOption =
        !!recent.data && recent.data.activity >= 3 && recent.data.results * 2 < recent.data.activity;
    } catch {
      /* No workout data on this deployment. */
    }
    return NextResponse.json(
      { jobs: result.jobs, ...(shortOption ? { shortOption } : {}) },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const origin = request.headers.get('origin');
    if (origin && origin !== request.nextUrl.origin) {
      return NextResponse.json({ error: 'Cross-origin submissions are not allowed.' }, { status: 403 });
    }
    if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
      return NextResponse.json({ error: 'Content-Type must be application/json.' }, { status: 415 });
    }
    const auth = await getAuthenticatedUser(request);
    if (!auth) return NextResponse.json({ error: 'Sign in to start an agent.' }, { status: 401 });
    const text = await request.text();
    if (text.length > 12000) return NextResponse.json({ error: 'Request is too large.' }, { status: 413 });
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
    }
    const parsed = submission.safeParse(body);
    if (!parsed.success)
      return NextResponse.json(
        { error: 'Enter a request of 10–2,000 characters and a valid request ID.' },
        { status: 400 },
      );
    if ((await resolveAccessTierForUser(auth.user, auth.supabase)) !== 'full')
      return NextResponse.json({error:'Full access required.'},{status:403});
    if (localQueue()) {
      const run = await getServiceRoleSupabase().rpc('levelupos_submit_workout', {
        owner_id: auth.user.id,
        nonce: parsed.data.request_id,
        prompt: parsed.data.message,
      });
      if (run.error || !run.data) throw new AgentBackendError(503, 'Workout queue unavailable.');
      if (run.data.error === 'limit')
        throw new AgentBackendError(429, 'Daily limit reached. Resets at midnight UTC.');
      if (run.data.error) throw new AgentBackendError(409, 'A workout is already queued or running.');
      return NextResponse.json(run.data, { status: 202, headers: { 'Cache-Control': 'no-store' } });
    }
    const health = await agentBackend('health');
    if (!health.ready || health.execution_mode !== 'local' || health.paid_ai !== false)
      throw new AgentBackendError(503, 'Local-only agent backend is not ready.');
    const result = await agentBackend('jobs', {
      method: 'POST',
      body: JSON.stringify({ ...parsed.data, user_id: auth.user.id }),
    });
    try {
      const {error}=await getServiceRoleSupabase().from('levelupos_cost_railway_watch').upsert({
        user_id:auth.user.id,watch_until:new Date(Date.now()+600000).toISOString()
      },{onConflict:'user_id'});
      if(error)console.warn('Railway cost watch unavailable');
    } catch { console.warn('Railway cost watch unavailable'); }
    return NextResponse.json(result, { status: 202, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return failure(error);
  }
}
