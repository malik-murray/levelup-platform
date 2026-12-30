import type { SupabaseClient } from '@supabase/supabase-js';
import type { AgentScope } from './agent-context';
export type Agent = AgentScope | 'chief' | 'workout' | 'manager' | 'fitness' | 'news' | 'emotions';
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
  const mini =
    /^gpt-4o-mini(-2024-07-18)?$/.test(actual) &&
    ['default', 'standard'].includes(data?.service_tier ?? 'default');
  // Standard text rates per million. https://developers.openai.com/api/docs/models/gpt-6-luna
  // Standard GPT-4o snapshots; leave legacy/unknown variants unpriced.
  const four =
    /^gpt-4o(-2024-(08-06|11-20))?$/.test(actual) &&
    ['default', 'standard'].includes(data?.service_tier ?? 'default');
  const luna =
    /^gpt-6-luna(-\d{4}-\d\d-\d\d)?$/.test(actual) &&
    ['default', 'standard'].includes(data?.service_tier ?? 'default');
  const local = actual === 'local-rule-planner-v1' && input === 0 && output === 0 && calls === 0 && cached === 0 && writes === 0;
  const cost =
    local ? 0 : known && luna && calls === 0 && cached + writes <= input
      ? (((input - cached - writes) * 0.1 + cached * 0.01 + writes * 0.125) * (input > 272000 ? 2 : 1) +
          output * (input > 272000 ? 0.75 : 0.5)) /
        1e6
      : known && mini && calls === 0 && cached <= input && !writes
        ? ((input - cached) * 0.15 + cached * 0.075 + output * 0.6) / 1e6
        : known && four && calls === 0 && cached <= input && !writes
        ? ((input - cached) * 2.5 + cached * 1.25 + output * 10) / 1e6
        : known && priced && calls !== null && cached + writes <= input
          ? (((input - cached - writes) * 2 + cached * 0.1 + writes * 2.5) * (input > 272000 ? 2 : 1) +
              output * (input > 272000 ? 15 : 10)) /
              1e6 +
            calls * 0.01
          : null;
  return {
    model: actual,
    input_tokens: known || local ? input : null,
    output_tokens: known || local ? output : null,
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

export function workoutEvents(user_id: string, raw: unknown) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 40).flatMap((e) => {
    if (
      typeof e?.event_key !== 'string' ||
      !/^(manager|workout):[0-9a-f-]{36}$/.test(e.event_key) ||
      typeof e.model !== 'string' ||
      typeof e.created_at !== 'number' ||
      e.created_at < 1e9 ||
      e.created_at > Date.now() / 1000 + 300 ||
      !Number.isFinite(e.created_at)
    )
      return [];
    const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/New_York' }).format(
      new Date(e.created_at * 1000),
    );
    return [
      {
        user_id,
        agent: e.event_key.startsWith('manager:') ? 'manager' : 'workout',
        day,
        event_key: e.event_key,
        ...measure(e.model, {
          usage: {
            input_tokens: e.input_tokens,
            output_tokens: e.output_tokens,
            input_tokens_details: { cached_tokens: e.cache_read_tokens },
          },
          output: [],
        }),
      },
    ];
  });
}
