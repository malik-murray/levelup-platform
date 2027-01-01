/** @jest-environment jsdom */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import LinkedInQueue from './LinkedInQueue';
import type { Prospect } from '@/lib/levelupos/sales';

test('LinkedIn queue approves saved messages and records only an explicitly confirmed manual contact', async()=>{
  const container=document.createElement('div'),root=createRoot(container);
  const flags=globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT?:boolean};
  const previous=flags.IS_REACT_ACT_ENVIRONMENT; flags.IS_REACT_ACT_ENVIRONMENT=true;
  const fetchBefore=globalThis.fetch;
  const draft={channel:'linkedin' as const,destination:'https://www.linkedin.com/in/example-person/',subject:'',body:'Hello, would a workflow assessment help?'};
  const p={id:'linkedin',version:1,title:'Synthetic Firm',stage:'new',touches:[],approved_at:null,draft,rank:1,suggestions:{linkedin_body:draft.body}} as unknown as Prospect;
  const other={...p,id:'other',title:'Approved elsewhere',approved_at:'2026-12-30T15:00:00Z',draft:{channel:'email' as const,destination:'other@example.test',subject:'Other',body:'Other'}};
  let leads=[p,other];
  const mock=jest.fn(async (_url:string,init:RequestInit)=>{
    const body=JSON.parse(String(init.body));
    const lead=leads.find(x=>x.id===body.id)!;
    const result={...lead,version:lead.version+1};
    if(body.action.kind==='save_draft'){result.draft=body.action.draft;result.approved_at=null;}
    if(body.action.kind==='approve')result.approved_at='2026-12-30T15:00:00Z';
    if(body.action.kind==='record_contact'){result.stage='contacted';result.touches=[{...lead.draft,at:'2026-12-30T15:05:00Z',approved_at:lead.approved_at!}];result.approved_at=null;}
    return {ok:true,json:async()=>({lead:result})} as Response;
  });
  globalThis.fetch=mock as unknown as typeof fetch;
  const render=()=>root.render(<LinkedInQueue leads={leads} busy={false} setBusy={()=>{}} replaceLead={lead=>{leads=leads.map(p=>p.id===lead.id?lead:p);render();}}/>);
  const button=(prefix:string)=>Array.from(container.querySelectorAll('button')).find(b=>b.textContent?.startsWith(prefix))!;
  try{
    await act(async()=>render());
    expect(container.querySelectorAll('article')).toHaveLength(1);
    expect(container.textContent).toContain('Unused LinkedIn drafts:');
    await act(async()=>button('Approve this draft').click());
    expect(mock).toHaveBeenCalledTimes(2);
    expect(container.querySelectorAll('article')).toHaveLength(0);
    await act(async()=>button('Approved').click());
    expect(container.querySelector('article a')?.getAttribute('href')).toBe(draft.destination);
    await act(async()=>button('Mark sent on LinkedIn').click());
    expect(mock).toHaveBeenCalledTimes(2);
    await act(async()=>button('Confirm manual contact').click());
    expect(mock.mock.calls.map(([url,init])=>[url,JSON.parse(String(init.body)).action.kind])).toEqual([['/api/levelupos/sales','save_draft'],['/api/levelupos/sales','approve'],['/api/levelupos/sales','record_contact']]);
    await act(async()=>button('Sent').click());
    expect(container.querySelector('article')?.textContent).toContain('Synthetic Firm');
    expect(mock).toHaveBeenCalledTimes(3);
  }finally{await act(async()=>root.unmount());globalThis.fetch=fetchBefore;flags.IS_REACT_ACT_ENVIRONMENT=previous;}
});
