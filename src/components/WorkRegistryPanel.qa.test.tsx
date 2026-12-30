import { renderToStaticMarkup } from 'react-dom/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import WorkRegistryPanel from './WorkRegistryPanel';

function syntheticDb(failedTable: string): SupabaseClient {
  return {
    from(table: string) {
      const result = { data: table === failedTable ? null : [], error: table === failedTable ? { message: 'synthetic read failure' } : null, count: 0 };
      const chain = { select: () => chain, eq: () => chain, not: () => chain, order: () => chain, limit: async () => result };
      return chain;
    },
  } as unknown as SupabaseClient;
}

describe('Work Registry read-error rendering on exact application source', () => {
  for (const compact of [true, false]) {
    for (const failedTable of ['levelupos_work_registry', 'levelupos_work_leases']) {
      test(`fails closed (compact=${compact}, table=${failedTable})`, async () => {
        const markup = renderToStaticMarkup(await WorkRegistryPanel({
          db: syntheticDb(failedTable), userId: '00000000-0000-4000-8000-000000000001', compact,
        }));
        expect(markup).toContain('aria-label="Work registry"');
        expect(markup).toContain('role="status"');
        expect(markup).toContain('Coordination data unavailable.');
        expect(markup).toContain('do not assume resources are free.');
        expect(markup).not.toContain('No active registered work');
        expect(markup).not.toContain('Open coordination');
        expect(markup).not.toContain('synthetic read failure');
      });
    }
  }
});
