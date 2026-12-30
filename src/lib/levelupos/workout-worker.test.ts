import type { SupabaseClient } from '@supabase/supabase-js';
import { processWorkout } from './workout-worker';
import { measure } from './usage-server';

afterEach(() => jest.restoreAllMocks());

test('prices uncached, cached and output tokens, missing counts remain unpriced', () => {
  expect(
    measure('gpt-6-luna', {
      output: [],
      usage: { input_tokens: 1000, input_tokens_details: { cached_tokens: 200 }, output_tokens: 100 },
    }).estimated_usd,
  ).toBeCloseTo(0.000132, 10);
  expect(measure('gpt-6-luna', { output: [] }).estimated_usd).toBeNull();
});
test.each([true, false])(
  'records phase-specific usage without prompt content; manager succeeds = %s',
  async (ok) => {
    const events: Record<string, unknown>[] = [];
    const save = jest.fn();
    const db = {
      rpc: async () => ({ data: [{ user_id: 'owner', id: 'job', request: 'example request' }] }),
      from: () => ({
        select: () => ({eq:()=>({maybeSingle:async()=>({data:{block_paid:false},error:null})})}),
        upsert: async (row: Record<string, unknown>) => {
          events.push(row);
          return { error: null };
        },
        update: (row: unknown) => {
          save(row);
          const q = { eq: () => q, select: () => q, single: async () => ({ error: null }) };
          return q;
        },
      }),
    } as unknown as SupabaseClient;
    const fetcher = jest
      .spyOn(global, 'fetch')
      .mockImplementation(async () =>
        Response.json({
          model: 'gpt-6-luna',
          status: ok ? 'completed' : 'incomplete',
          usage: { input_tokens: 100, output_tokens: 20 },
          output: [{ type: 'message', content: [{ type: 'output_text', text: 'example brief' }] }],
        }),
      );
    expect(await processWorkout(db)).toBe(ok ? 'completed' : 'failed');
    expect(fetcher).toHaveBeenCalledTimes(ok ? 2 : 1);
    expect(events.map((x) => x.agent)).toEqual(ok ? ['manager','workout'] : ['manager']);
    expect(events.map((x) => x.event_key)).toEqual(ok ? ['manager:job', 'workout:job'] : ['manager:job']);
    expect(JSON.stringify(events)).not.toContain('example');
    if (ok) expect(fetcher.mock.calls[1][1]?.body).toContain('example brief');
    expect(save).toHaveBeenCalledTimes(1);
  },
);
