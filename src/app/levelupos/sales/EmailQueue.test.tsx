/** @jest-environment jsdom */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import EmailQueue from './EmailQueue';
import type { Draft, Prospect } from '@/lib/levelupos/sales';

const verified=(draft:Draft)=>({email_review:{schema:1,status:'reviewed',requestedAt:'2026-12-30T15:00:00Z',original:draft,candidate:draft,checks:[],semantic:{reviewedAt:'2026-12-30T15:01:00Z',score:95,rationale:'Synthetic fixture review',draft,rubric:{accuracy:10,relevance:10,subject:10,clarity:9,mechanics:9,appeal:9,value:9,credibility:9,cta:10,compliance:10}}}});
test('100 ranked drafts require separate manual batches of at most 20', async () => {
  const container = document.createElement('div');
  const root = createRoot(container);
  const leads = Array.from({length:100}, (_,i)=>({
    id:String(i),version:1,title:'Firm '+i,stage:'new',touches:[],approved_at:null,
    research_evidence:{score:i>=80?9:6,job:{title:'Dispatch'}},
    draft:{channel:'email',destination:'test'+i+'@example.test',subject:'Test',body:'Test only'}
  })).map(p=>({...p,suggestions:verified(p.draft as Draft)})) as unknown as Prospect[];
  const button=(prefix:string)=>Array.from(container.querySelectorAll('button')).find(b=>b.textContent?.startsWith(prefix))!;
  const boxes=()=>Array.from(container.querySelectorAll<HTMLInputElement>('input[type=checkbox]'));
  const flags = globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT?:boolean};
  const prev=flags.IS_REACT_ACT_ENVIRONMENT;
  flags.IS_REACT_ACT_ENVIRONMENT=true;
  try {
    await act(async()=>root.render(<EmailQueue leads={leads} total={100} busy={false}
      connected="malik@levelupsolutions1.com" setBusy={jest.fn()} replaceLead={jest.fn()} refresh={jest.fn()}/>));
    expect(boxes()).toHaveLength(100);
    expect(container.textContent).toContain('Unused email drafts: 100 / 100');
    await act(async()=>button('Select top 20').click());
    const selected=boxes().filter(b=>b.checked);
    expect(selected).toHaveLength(20);
    expect(selected.every(b=>b.closest('article')?.textContent?.includes('9/10'))).toBe(true);
    expect(button('Send approved')).toBeUndefined();
    expect(button('Approve selected').disabled).toBe(false);
    await act(async()=>boxes()[20].click());
    expect(button('Approve selected').disabled).toBe(true);
    expect(button('Send approved')).toBeUndefined();
  } finally {
    await act(async()=>root.unmount());
    flags.IS_REACT_ACT_ENVIRONMENT=prev;
  }
});

test('review draft approval follows the full message and moves to Approved without sending', async()=>{
  const container=document.createElement('div'),root=createRoot(container);
  const flags=globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT?:boolean};
  const previous=flags.IS_REACT_ACT_ENVIRONMENT; flags.IS_REACT_ACT_ENVIRONMENT=true;
  const fetchBefore=globalThis.fetch;
  const draft={channel:'email' as const,destination:'review@example.test',subject:'One subject',body:'Review this complete message first.'};
  const p={id:'review',version:1,title:'Review Firm',stage:'new',touches:[],approved_at:null,rank:1,draft,suggestions:verified(draft)} as unknown as Prospect;
  const approved={...p,id:'approved',title:'Approved Firm',approved_at:'2026-12-30T15:00:00Z',draft:{...draft,destination:'approved@example.test'}};
  const sent={...p,id:'sent',title:'Sent Firm',stage:'contacted',draft:{...draft,destination:'sent@example.test',subject:'',body:''},touches:[{...draft,destination:'sent@example.test',at:'2026-12-30T15:00:00Z',approved_at:'2026-12-30T14:00:00Z'}]} as Prospect;
  let leads=[p,approved,sent];
  const mock=jest.fn(async (_url:string,init:RequestInit)=>{
    const body=JSON.parse(String(init.body));
    const lead=leads.find(x=>x.id===body.id)!;
    return {ok:true,json:async()=>({lead:{...lead,version:lead.version+1,draft:body.action.kind==='save_draft'?body.action.draft:lead.draft,approved_at:body.action.kind==='approve'?'2026-12-30T15:00:00Z':null}})} as Response;
  });
  globalThis.fetch=mock as unknown as typeof fetch;
  const render=()=>root.render(<EmailQueue leads={leads} total={leads.length} busy={false} connected="malik@levelupsolutions1.com" setBusy={()=>{}} replaceLead={lead=>{leads=leads.map(x=>x.id===lead.id?lead:x);render();}} refresh={async()=>{}}/>);
  const button=(prefix:string)=>Array.from(container.querySelectorAll('button')).find(b=>b.textContent?.startsWith(prefix))!;
  try{
    await act(async()=>render());
    expect(container.querySelector('article')?.textContent).toContain('Review Firm');
    expect(container.querySelector('article')?.textContent).not.toContain('Approved Firm');
    const article=container.querySelector('article')!;
    const message=Array.from(article.querySelectorAll('p')).find(v=>v.textContent?.includes(draft.body))!;
    const approve=button('Approve this draft');
    expect(approve.disabled).toBe(false);
    expect(message.compareDocumentPosition(approve)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(article.querySelector('input[type=checkbox]')!.compareDocumentPosition(message)&Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    await act(async()=>approve.click());
    expect(mock.mock.calls.map(([url,init])=>[url,JSON.parse(String(init.body)).action.kind])).toEqual([['/api/levelupos/sales','save_draft'],['/api/levelupos/sales','approve']]);
    expect(container.querySelectorAll('article')).toHaveLength(0);
    await act(async()=>button('Approved').click());
    expect(Array.from(container.querySelectorAll('article')).map(v=>v.textContent)).toEqual(expect.arrayContaining([expect.stringContaining('Review Firm'),expect.stringContaining('Approved Firm')]));
    await act(async()=>button('Sent').click());
    expect(container.querySelector('article')?.textContent).toContain('Sent Firm');
    expect(mock).toHaveBeenCalledTimes(2);
  }finally{await act(async()=>root.unmount());globalThis.fetch=fetchBefore;flags.IS_REACT_ACT_ENVIRONMENT=previous;}
});

test('Review Emails queues only unapproved first touches and does not approve or send',async()=>{
  const container=document.createElement('div'),mounted=createRoot(container);
  const flags=globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT?:boolean};
  const previous=flags.IS_REACT_ACT_ENVIRONMENT;flags.IS_REACT_ACT_ENVIRONMENT=true;
  const originalFetch=globalThis.fetch;
  const draft={channel:'email' as const,destination:'review@example.test',subject:'More billable time?',body:'Would you be open to a brief conversation? Opt out by replying no thanks.'};
  const p={id:'pending',version:1,title:'Pending Firm',stage:'new',touches:[],approved_at:null,draft,suggestions:{}} as unknown as Prospect;
  const approved={...p,id:'approved',approved_at:'2026-12-30T15:00:00Z',draft:{...draft,destination:'already@example.test'}};
  const contacted={...p,id:'contacted',stage:'contacted',draft:{...draft,destination:'old@example.test'}} as Prospect;
  const mock=jest.fn(async (_url:string,_init:RequestInit)=>({ok:true,json:async()=>({lead:{...p,version:2,suggestions:{email_review:{status:'pending'}}}})}) as Response);
  globalThis.fetch=mock as unknown as typeof fetch;
  try{
    await act(async()=>mounted.render(<EmailQueue leads={[p,approved,contacted]} total={3} busy={false} setBusy={()=>{}} replaceLead={()=>{}} refresh={async()=>{}}/>));
    const buttons=()=>Array.from(container.querySelectorAll('button'));
    expect(buttons().find(b=>b.textContent==='Approve this draft')?.disabled).toBe(true);
    await act(async()=>buttons().find(b=>b.textContent==='Review Emails')!.click());
    expect(mock).toHaveBeenCalledTimes(1);
    const [url,init]=mock.mock.calls[0];expect(url).toBe('/api/levelupos/sales');
    expect(JSON.parse(String(init.body))).toEqual({id:p.id,version:1,action:{kind:'queue_email_review',draft}});
  }finally{await act(async()=>mounted.unmount());globalThis.fetch=originalFetch;flags.IS_REACT_ACT_ENVIRONMENT=previous;}
});
