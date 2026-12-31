import type {SupabaseClient} from '@supabase/supabase-js';
import {readOpenAIProjectBilling,syncOpenAIProjectBilling} from './openai-billing';
const project='proj_synthetic', now=new Date('2026-12-30T02:00:00Z'),month='2026-12-01';
const response=(rows:unknown[],more=false,next:string|null=null)=>({ok:true,json:async()=>({data:[{results:rows}],has_more:more,next_page:next})}) as Response;
const cost=(v:number,p=project)=>({project_id:p,amount:{value:v,currency:'usd'}});
const usage={project_id:project,input_tokens:120,output_tokens:50,num_model_requests:3};
test('fetches only the requested project with GET, paginates, and reconciles actual cost independently of tokens',async()=>{
 const f=jest.fn(async (url:string,options:RequestInit)=>{
  const parsed=new URL(url);
  expect(parsed.origin).toBe('https://api.openai.com');
  expect(parsed.searchParams.get('project_ids')).toBe(project);
  expect(parsed.searchParams.get('group_by')).toBe('project_id');
  expect(options.method).toBe('GET');
  expect(options.redirect).toBe('error');
  return parsed.pathname.endsWith('/costs')?(parsed.searchParams.has('page')?response([cost(.3)]):response([cost(.2)],true,'next')):response([usage]);
 });
 await expect(readOpenAIProjectBilling('synthetic-key',project,month,now,f as unknown as typeof fetch)).resolves.toEqual({usd:.5,input:120,output:50,requests:3});
 expect(f).toHaveBeenCalledTimes(3);
});
test('rejects unrelated project, malformed pages, and API errors instead of inventing zero',async()=>{
 const wrong=jest.fn(async()=>response([cost(1,'proj_other')])) as unknown as typeof fetch;
 await expect(readOpenAIProjectBilling('synthetic-key',project,month,now,wrong)).rejects.toThrow();
 const bad=jest.fn(async()=>({ok:false,status:403})) as unknown as typeof fetch;
 await expect(readOpenAIProjectBilling('synthetic-key',project,month,now,bad)).rejects.toThrow('request failed');
});
function dbFixture(prior:number,threshold=0) {
 const upserts:unknown[]=[];
 const db={from:(table:string)=>{
  type Chain={select:()=>Chain;eq:()=>Chain;maybeSingle:()=>Promise<{error:null;data:{alerts:boolean;alert_above_usd:number}|{confirmed_usd:number}}>;upsert:(value:unknown,opts:unknown)=>Promise<{error:null}>};
  const chain:Chain={select:()=>chain,eq:()=>chain,maybeSingle:async()=>({error:null,data:table==='levelupos_cost_settings'?{alerts:true,alert_above_usd:threshold}:{confirmed_usd:prior}}),upsert:async(value:unknown,opts:unknown)=>{upserts.push({table,value,opts});return {error:null}}};
  return chain;
 }} as unknown as SupabaseClient;
 return {db,upserts};
}
test('positive delta above zero threshold queues an owner-scoped deduplicated notification and stores a provider total',async()=>{
 const {db,upserts}=dbFixture(.2);
 const f=jest.fn(async(url:string)=>url.includes('/costs?')?response([cost(.5)]):response([usage])) as unknown as typeof fetch;
 await syncOpenAIProjectBilling(db,'synthetic-owner','2026-12-29',now,'synthetic-key',project,f);
 expect(upserts).toEqual([
  expect.objectContaining({table:'levelupos_cost_events',value:expect.objectContaining({user_id:'synthetic-owner',kind:'unexpected',details:expect.objectContaining({provider_delta_usd:.3})}),opts:{onConflict:'user_id,event_id',ignoreDuplicates:true}}),
  expect.objectContaining({table:'levelupos_provider_costs',value:expect.objectContaining({user_id:'synthetic-owner',confirmed_usd:.5,provider:'openai',source_note:expect.stringContaining('not paid')})})
 ]);
});
test('unchanged totals do not alert; provider failure or unexpected empty result does not overwrite verified spend',async()=>{
 const {db,upserts}=dbFixture(.5);
 const f=jest.fn(async(url:string)=>url.includes('/costs?')?response([cost(.5)]):response([usage])) as unknown as typeof fetch;
 await syncOpenAIProjectBilling(db,'synthetic-owner','2026-12-29',now,'synthetic-key',project,f);
 expect(upserts).toHaveLength(1);
 const empty=jest.fn(async()=>response([])) as unknown as typeof fetch;
 await expect(syncOpenAIProjectBilling(db,'synthetic-owner','2026-12-29',now,'synthetic-key',project,empty)).rejects.toThrow('unexpectedly empty');
 expect(upserts).toHaveLength(1);
});
