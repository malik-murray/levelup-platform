import type { SupabaseClient } from '@supabase/supabase-js';
import type { AgentScope } from './agent-context';
type Agent = AgentScope | 'chief' | 'workout';
function count(v: unknown) {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : null;
}
export function measure(model: string, body: unknown) {
  const data = body as {
    usage?: {
      input_tokens?: number;
      output_tokens?: number;
      input_tokens_details?: { cached_tokens?: number; cache_write_tokens?: number };
    };
    output?: { type: string }[];
    service_tier?: string;
    model?: string;
  } | null;
  const usage = data?.usage;
  const input = count(usage?.input_tokens),
    output = count(usage?.output_tokens);
  const cached = count(usage?.input_tokens_details?.cached_tokens ?? 0) ?? 0;
  const writes = count(usage?.input_tokens_details?.cache_write_tokens ?? 0) ?? 0;
  const calls = Array.isArray(data?.output)
    ? data.output.filter((x) => x?.type === 'web_search_call').length
    : null;
  const actual = data?.model || model;
  // Standard tier, default retention. https://developers.openai.com/api/docs/models/gpt-6.2-sol
  const priced =
    /^gpt-6\.2-sol(-\d{4}-\d\d-\d\d)?$/.test(actual) &&
    ['default', 'standard'].includes(data?.service_tier ?? 'default');
  const known = input !== null && output !== null && input + output > 0;
  const cost =
    known && priced && calls !== null && cached + writes <= input
      ? (((input - cached - writes) * 2 + cached * 0.1 + writes * 2.5) * (input > 272000 ? 2 : 1) +
          output * (input > 272000 ? 15 : 10)) /
          1e6 +
        calls * 0.01
      : null;
  return {
    model: actual,
    input_tokens: known ? input : null,
    output_tokens: known ? output : null,
    search_calls: calls,
    estimated_usd: cost,
  };
}
export async function recordResponse(
  db: SupabaseClient,
  user_id: string,
  agent: Agent,
  day: string,
  event_key: string,
  model: string,
  body: unknown,
) {
  const { error } = await db
    .from('levelupos_agent_usage')
    .upsert(
      { user_id, agent, day, event_key, ...measure(model, body) },
      { onConflict: 'user_id,agent,event_key', ignoreDuplicates: true },
    );
  if (error) throw new Error('Usage unavailable');
}
