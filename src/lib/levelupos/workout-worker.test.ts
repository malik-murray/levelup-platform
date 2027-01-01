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
  'uses zero-token local execution; supported request = %s',
  async (ok) => {
    const events: Record<string, unknown>[] = [];
    const save = jest.fn();
    const db = {
      rpc: async () => ({ data: [{ user_id: 'owner', id: 'job', request: ok ? 'Create a 20 minute walking workout' : 'Create a workout after knee surgery' }] }),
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
    const fetcher = jest.spyOn(global, 'fetch').mockRejectedValue(new Error('External I/O prohibited'));
    expect(await processWorkout(db)).toBe(ok ? 'completed' : 'failed');
    expect(fetcher).not.toHaveBeenCalled();
    expect(events.map(x=>x.agent)).toEqual(ok ? ['manager','workout'] : []);
    if(ok) {
      expect(events.every(x=>x.estimated_usd===0&&x.input_tokens===0&&x.output_tokens===0)).toBe(true);
      expect(JSON.stringify(events)).not.toContain('walking workout');
      expect(save.mock.calls[0][0].output).toContain('20 minutes');
    }
    expect(save).toHaveBeenCalledTimes(1);
  },
);

