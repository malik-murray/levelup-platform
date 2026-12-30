/** @jest-environment jsdom */
import {act} from 'react';
import {createRoot} from 'react-dom/client';
import SharedEmailTemplate from './SharedEmailTemplate';
const t={proof:'Fictional experience',offer:'No Charge and no ongoing commitment.',cta:'Would a 15-minute call work?',signature:'Sample Founder',optout:'To opt out, reply no thanks.',use_shared_cta:false};
test('shared sections from an edited draft require preview and explicit bulk save',async()=>{
  const container=document.createElement('div'),root=createRoot(container);
  const originalFetch=global.fetch, refresh=jest.fn(async()=>{}),setBusy=jest.fn();
  const requests:Record<string,unknown>[]=[];
  global.fetch=jest.fn(async(_url,options)=>{
    const payload=JSON.parse(String(options?.body));requests.push(payload);
    const data=payload.action==='extract'?{template:t}:payload.action==='preview'?{
      token:'a'.repeat(32),eligible:20,changed:19,skipped:1,skipped_names:['Unknown format'],
      samples:[{title:'Fictional HVAC',before:'Custom introduction. Old proof.',after:'Custom introduction. New proof.'}]
    }:{eligible:20,changed:19,skipped:1,skipped_names:[],revision:2};
    return {ok:true,json:async()=>data} as Response;
  });
  const flags=globalThis as typeof globalThis&{IS_REACT_ACT_ENVIRONMENT?:boolean},prev=flags.IS_REACT_ACT_ENVIRONMENT;
  flags.IS_REACT_ACT_ENVIRONMENT=true;
  const byText=(prefix:string)=>Array.from(container.querySelectorAll('button')).find(b=>b.textContent?.startsWith(prefix))!;
  try{
    await act(async()=>root.render(<SharedEmailTemplate source={{title:'Fixture firm',body:'Edited source body'}} busy={false} setBusy={setBusy} refresh={refresh}/>));
    expect(requests.map(r=>r.action)).toEqual(['extract']);
    expect(container.textContent).toContain('Shared sections loaded from Fixture firm');
    expect(byText('Apply to')).toBeUndefined();
    await act(async()=>byText('Preview all').click());
    expect(container.textContent).toContain('19 of 20');
    expect(container.textContent).toContain('Unknown format');
    expect(container.textContent).toContain('Custom introduction. New proof.');
    expect(requests.map(r=>r.action)).toEqual(['extract','preview']);
    await act(async()=>byText('Apply to').click());
    expect(requests.map(r=>r.action)).toEqual(['extract','preview','apply']);
    expect(requests[2].token).toBe('a'.repeat(32));
    expect(requests[2].template).toEqual(t);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain('Nothing sent.');
  }finally{await act(async()=>root.unmount());global.fetch=originalFetch;flags.IS_REACT_ACT_ENVIRONMENT=prev;}
});
