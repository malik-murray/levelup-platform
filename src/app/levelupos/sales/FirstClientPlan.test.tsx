/** @jest-environment jsdom */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import FirstClientPlan from './FirstClientPlan';
import type { Prospect } from '@/lib/levelupos/sales';

test('quiet-hours checklist saves manually and paid milestones are distinct from CRM wins', async () => {
  const container = document.createElement('div');
  const root = createRoot(container);
  const flags = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const oldFlag = flags.IS_REACT_ACT_ENVIRONMENT;
  const oldFetch = globalThis.fetch;
  const fetchMock = jest.fn(async (_url: string, init?: RequestInit) => ({
    ok: true,
    json: async () => init?.method === 'PATCH'
      ? JSON.parse(String(init.body))
      : { day: '2026-12-30', tasks: {}, paidClients: [], history: {} },
  }));
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  flags.IS_REACT_ACT_ENVIRONMENT = true;
  const openPipeline = jest.fn();
  try {
    const leads = [{ id: 'a', title: 'Example', stage: 'won', touches: [] }] as unknown as Prospect[];
    await act(async () => root.render(<FirstClientPlan leads={leads} total={1} loaded now={Date.parse('2026-12-30T05:53:00Z')} openPipeline={openPipeline} />));
    expect(container.textContent).toContain('Preparation window · no outreach');
    expect(container.textContent).toContain('0 / 1 paying client confirmed');
    expect(container.textContent).toContain('1 CRM wins');
    const boxes = Array.from(container.querySelectorAll<HTMLInputElement>('input[type=checkbox]'));
    await act(async () => boxes[1].click());
    expect(boxes[1].checked).toBe(true);
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toEqual({ day: '2026-12-30', task: 'drafts', done: true });
    await act(async () => boxes[0].click());
    expect(container.textContent).toContain('First paying client confirmed');
    expect(JSON.parse(String(fetchMock.mock.calls[2][1]?.body))).toEqual({ kind: 'payment', prospectId: 'a', confirmed: true });
    await act(async () => container.querySelector('button')?.click());
    expect(openPipeline).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls.every(([url]) => url === '/api/levelupos/sales/plan')).toBe(true);
  } finally {
    await act(async () => root.unmount());
    flags.IS_REACT_ACT_ENVIRONMENT = oldFlag;
    globalThis.fetch = oldFetch;
  }
});
