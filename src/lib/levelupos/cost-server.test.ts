import type {SupabaseClient} from '@supabase/supabase-js';
import {assertPaidAllowed, PaidAIBlocked, runCostMonitor, syncRailwayUsage} from './cost-server';
import {agentBackend} from './client';
jest.mock('./client',()=>({agentBackend:jest.fn()}));
const backend=jest.mocked(agentBackend);
const owner='00000000-0000-4000-8000-000000000001';
const env={...process.env};
afterEach(()=>{process.env={...env};jest.clearAllMocks();});

function fakeDb(blocked=false,watch:unknown=null) {
 const upsert=jest.fn(async()=>({error:null}));
 const rpc=jest.fn(async()=>({error:null}));
 const db={rpc,from:(table:string)=>({upsert,select:()=>({eq:()=>({maybeSingle:async()=>({error:null,data:table==='levelupos_cost_railway_watch'?watch:{block_paid:blocked,alerts:true}})})})})} as unknown as SupabaseClient;
 return {db,upsert,rpc};
}
test('paid calls blocked by owner setting and DB failure fails closed',async()=>{
 await expect(assertPaidAllowed(fakeDb(true).db,owner)).rejects.toBeInstanceOf(PaidAIBlocked);
 await expect(assertPaidAllowed(fakeDb(false).db,owner)).resolves.toBeUndefined();
 const bad={from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({error:{message:'down'}})})})})} as unknown as SupabaseClient;
 await expect(assertPaidAllowed(bad,owner)).rejects.toThrow('Cost controls unavailable');
});
test('does not keep idle Railway awake, imports only when active and reconciles once in evening',async()=>{
 process.env.LEVELUPOS_COST_OWNER_ID=owner;process.env.LEVELUPOS_AGENTOS_URL='https://example.test';process.env.LEVELUPOS_AGENTOS_KEY='fake';
 let f=fakeDb();
 await runCostMonitor(f.db,new Date('2026-12-29T20:00:00Z'));
 expect(backend).not.toHaveBeenCalled();
 expect(f.rpc).toHaveBeenCalledWith('levelupos_cost_check_charges');
 backend.mockResolvedValue({jobs:[],usage:[]});
 f=fakeDb(false,{watch_until:'2026-12-29T20:10:00Z',checked_day:null});
 await runCostMonitor(f.db,new Date('2026-12-29T20:05:00Z'));
 expect(backend).toHaveBeenCalledWith('jobs?user_id='+owner);
 backend.mockClear();
 f=fakeDb(false,{watch_until:null,checked_day:'2026-12-29'});
 await runCostMonitor(f.db,new Date('2026-12-30T02:10:00Z'));
 expect(backend).not.toHaveBeenCalled();
 expect(f.rpc).toHaveBeenCalledWith('levelupos_cost_daily');
});
test('Railway usage is owner-scoped, manager/workout separated, and uses idempotent upsert',async()=>{
 const {db,upsert}=fakeDb();
 backend.mockResolvedValue({jobs:[],usage:['manager','workout'].map(phase=>({
  event_key:phase+':00000000-0000-4000-8000-000000000002',created_at:Date.parse('2026-12-29T20:00:00Z')/1000,model:'gpt-4o-mini',input_tokens:100,output_tokens:10
 }))});
 await expect(syncRailwayUsage(db,owner)).resolves.toEqual({events:2,active:false});
 expect(upsert).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({user_id:owner,agent:'manager'}),expect.objectContaining({user_id:owner,agent:'workout'})]),{onConflict:'user_id,agent,event_key',ignoreDuplicates:true});
});

test('private daily report reconciles a matched payment with a snapshot, not adding invoices or estimates',async()=>{
 const {enrichDailyCostReport}=await import('./cost-server');
 const tx={id:'synthetic',name:'Vercel',date:'2026-12-29',amount:-20};
 const byTable:Record<string,unknown>={
  levelupos_cost_events:{details:{estimated_usd:.003}},
  transactions:[tx],categories:[],accounts:[],plaid_items:[],recurring_items:[],
  levelupos_provider_costs:[{provider:'vercel',confirmed_usd:21,source_note:'Synthetic fixture'}],
  levelupos_cost_finance_snapshots:{report_date:'2026-12-29',services:[{name:'Vercel',purpose:'Hosting',group:'technology',posted_usd:21,monthly_equivalent_usd:20,next_payment:null}]}
 };
 const update=jest.fn();const eqs:unknown[][]=[];
 const db={from:(table:string)=>{
  const result={data:byTable[table],error:null,count:table==='transactions'?1:null};
  type Chain = {
   then:(resolve:(value:unknown)=>unknown)=>Promise<unknown>;
   select:()=>Chain;eq:(...args:unknown[])=>Chain;gte:()=>Chain;lte:()=>Chain;order:()=>Chain;limit:()=>Chain;
   maybeSingle:()=>Promise<typeof result>;update:(value:unknown)=>Chain;
  };
  const chain:Chain={then:(resolve:(value:unknown)=>unknown)=>Promise.resolve(result).then(resolve),
   select:()=>chain,eq:(...args:unknown[])=>{eqs.push(args);return chain},gte:()=>chain,lte:()=>chain,order:()=>chain,limit:()=>chain,
   maybeSingle:async()=>result,update:(value:unknown)=>{update(value);return chain}};
  return chain;
 }} as unknown as SupabaseClient;
 await enrichDailyCostReport(db,owner,'2026-12-29');
 expect(update).toHaveBeenCalledWith({details:expect.objectContaining({estimated_usd:.003,posted_month_usd:21,recurring_month_usd:20,reconciled_invoices:1,summary_version:2,partial:false})});
 expect(eqs).toContainEqual(['user_id',owner]);
 expect(eqs).toContainEqual(['event_id','cost:daily:2026-12-29']);
});
