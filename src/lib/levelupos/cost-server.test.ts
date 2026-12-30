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
