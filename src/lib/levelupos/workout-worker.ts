import type { SupabaseClient } from '@supabase/supabase-js';
import { recordResponse } from './usage-server';
import { easternClock } from './sales-research';

export function localQueue() {
  return (
    !process.env.LEVELUPOS_AGENTOS_URL &&
    !process.env.LEVELUPOS_AGENTOS_KEY &&
    !!process.env.CRON_SECRET?.trim()
  );
}
type Job = { id: string; user_id: string; request: string };
const model = 'local-rule-planner-v1';
class PhaseError extends Error {}
function managerBrief(prompt: string) {
  const lower = prompt.toLowerCase();
  if (/\b(injur\w*|rehab\w*|pain|surgery|pregnan\w*|fractur\w*|dislocat\w*|medical|dizz\w*|hurt|limitation\w*|avoid|can't|cannot|no jumping|no squats|no push\W?ups)\b/.test(lower))
    throw new PhaseError('This request mentions a limitation or medical concern. Clarify permitted movements with a qualified professional before requesting a general workout.');
  const number = lower.match(/\b(\d{1,3})\s*[- ]?\s*(?:minutes?|mins?|min)\b/);
  const words: Record<string, number> = { five:5, ten:10, fifteen:15, twenty:20, thirty:30, forty:40, 'forty-five':45, sixty:60 };
  const word = lower.match(/\b(forty-five|five|ten|fifteen|twenty|thirty|forty|sixty)\s*[- ]?\s*minutes?\b/);
  const duration = number ? Number(number[1]) : word ? words[word[1]] : 20;
  if (duration < 5 || duration > 60) throw new PhaseError('The local planner supports 5 to 60 minutes.');
  if (!/\b(workout|exercise|fitness|training|cardio|strength|walk\w*|bodyweight|mobility|warm.?up|stretch\w*)\b/.test(lower))
    throw new PhaseError('The local planner supports general exercise requests only.');
  if (/\b(barbell|deadlift|bench press|marathon|sprint|hiit|heavy|advanced|dumbbell|kettlebell|gym machine|treadmill|cycle|cycling|swim|rowing|bike|resistance band)\b/.test(lower))
    throw new PhaseError('The local planner supports low-impact walking, general mobility and equipment-free beginner workouts only.');
  const kind = /\b(mobility|stretch\w*)\b/.test(lower) ? 'mobility' : /\b(walk\w*|cardio)\b/.test(lower) ? 'walk' : 'bodyweight';
  return {duration,kind,defaulted:!number&&!word};
}
function localPlan(brief: ReturnType<typeof managerBrief>) {
  const {duration,kind,defaulted}=brief;
  const warm=Math.min(5,Math.max(1,Math.floor(duration/5))), main=duration-2*warm;
  const action = kind === 'walk' ? 'Comfortable walking; ease your pace or pause as needed.' :
    kind === 'mobility' ? 'Gentle shoulder circles, ankle circles and comfortable standing or seated reaches; alternate each minute, rest as needed.' :
    'Repeat one minute each of comfortable marching, shallow sit-to-stands from a stable chair, wall push-ups and rest; skip any uncomfortable movement.';
  return [
    `Local beginner ${kind} workout — ${duration} minutes`,
    'Assumptions: adult, no equipment required, no known exercise restrictions; comfortable effort.',
    ...(defaulted?['No duration specified; using 20 minutes.']:[]),
    `Warm-up (${warm} min): easy marching or walking, gentle arm movements.`,
    `Main (${main} min): ${action} Stop when the allotted time ends.`,
    `Cool-down (${warm} min): slow walking or gentle seated movement and relaxed breathing.`,
    'Keep the effort easy to moderate. Stop for pain, dizziness or unusual shortness of breath. General exercise template, not individualized training or rehabilitation.',
    'Generated locally; no external AI or token charges.',
  ].join('\n');
}
async function recordLocal(db: SupabaseClient, job: Job, phase: 'manager'|'workout') {
  await recordResponse(db,job.user_id,phase,easternClock(new Date()).date,phase+':'+job.id,model,{
    model,output:[],usage:{ input_tokens:0, output_tokens:0 },
  });
}
export async function processWorkout(db: SupabaseClient) {
  const claim = await db.rpc('levelupos_claim_workout');
  if (claim.error) throw new Error('Queue unavailable');
  const job: Job | undefined = claim.data?.[0];
  if (!job) return 'idle';
  let result;
  try {
    const brief = managerBrief(job.request);
    await recordLocal(db,job,'manager');
    const output = localPlan(brief);
    await recordLocal(db,job,'workout');
    result = { status: 'completed', output: output.slice(0, 30000) };
  } catch (e) {
    result = {
      status: 'failed',
      error:
        e instanceof PhaseError ? e.message : 'Worker or usage recording failed. Review before resubmitting.',
    };
  }
  const saved = await db
    .from('levelupos_workout_jobs')
    .update(result)
    .eq('id', job.id)
    .eq('status', 'running')
    .select('id')
    .single();
  if (saved.error) throw new Error('Unable to finalize job');
  return result.status;
}
