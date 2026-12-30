/** @jest-environment jsdom */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import EmailQueue from './EmailQueue';
import type { Prospect } from '@/lib/levelupos/sales';

test('100 ranked drafts require separate manual batches of at most 20', async () => {
  const container = document.createElement('div');
  const root = createRoot(container);
  const leads = Array.from({length:100}, (_,i)=>({
    id:String(i),version:1,title:'Firm '+i,stage:'new',touches:[],approved_at:null,
    research_evidence:{score:i>=80?9:6,job:{title:'Dispatch'}},
    draft:{channel:'email',destination:'test'+i+'@example.test',subject:'Test',body:'Test only'}
  })) as unknown as Prospect[];
  const button=(prefix:string)=>Array.from(container.querySelectorAll('button')).find(b=>b.textContent?.startsWith(prefix))!;
  const boxes=()=>Array.from(container.querySelectorAll<HTMLInputElement>('input[type=checkbox]'));
  const flags = globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT?:boolean};
  const prev=flags.IS_REACT_ACT_ENVIRONMENT;
  flags.IS_REACT_ACT_ENVIRONMENT=true;
  try {
    await act(async()=>root.render(<EmailQueue leads={leads} total={100} busy={false}
      connected="malik@levelupsolutions1.com" setBusy={jest.fn()} replaceLead={jest.fn()} refresh={jest.fn()}/>));
    expect(boxes()).toHaveLength(100);
    await act(async()=>button('Select top 20').click());
    const selected=boxes().filter(b=>b.checked);
    expect(selected).toHaveLength(20);
    expect(selected.every(b=>b.parentElement?.textContent?.includes('9/10'))).toBe(true);
    expect(button('Send approved').disabled).toBe(true);
    expect(button('Approve selected').disabled).toBe(false);
    await act(async()=>boxes()[20].click());
    expect(button('Approve selected').disabled).toBe(true);
    expect(button('Send approved').disabled).toBe(true);
  } finally {
    await act(async()=>root.unmount());
    flags.IS_REACT_ACT_ENVIRONMENT=prev;
  }
});
