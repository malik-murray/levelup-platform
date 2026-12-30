import type { SupabaseClient } from '@supabase/supabase-js';

type Fetcher = typeof fetch;
type Row = Record<string, unknown>;
const object = (v: unknown): v is Row => !!v && typeof v === 'object' && !Array.isArray(v);
const count = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;

// Only read official usage endpoints; the admin key never reaches model calls or client code.
export async function readOpenAIProjectBilling(key: string, project: string, month: string, now: Date, request: Fetcher = fetch) {
  if (!key || !/^proj_[A-Za-z0-9_-]+$/.test(project) || !/^\d{4}-\d{2}-01$/.test(month)) throw new Error('Billing configuration invalid');
  const start = new Date(month+'T00:00:00Z');
  const next = new Date(start); next.setUTCMonth(next.getUTCMonth()+1);
  const end = Math.floor(Math.min(+now,+next)/1000);
  if (!Number.isFinite(+start) || end <= +start/1000) throw new Error('Billing date invalid');
  async function read(path: 'costs' | 'usage/completions', consume: (row:Row)=>void) {
    const params = new URLSearchParams({start_time:String(+start/1000),end_time:String(end),bucket_width:'1d',limit:'31',group_by:'project_id',project_ids:project});
    const seen = new Set<string>();
    for (let n=0;n<20;n++) {
      const response = await request('https://api.openai.com/v1/organization/'+path+'?'+params,{
        method:'GET',headers:{Authorization:'Bearer '+key},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)
      });
      if (!response.ok) throw new Error('OpenAI billing request failed');
      const page:unknown = await response.json();
      if (!object(page) || !Array.isArray(page.data) || typeof page.has_more !== 'boolean') throw new Error('Invalid billing page');
      for (const bucket of page.data) {
        if (!object(bucket) || !Array.isArray(bucket.results)) throw new Error('Invalid billing bucket');
        for (const row of bucket.results) {
          if (!object(row) || row.project_id !== project) throw new Error('Unexpected billing project');
          consume(row);
        }
      }
      if (!page.has_more) return;
      if (typeof page.next_page !== 'string' || !page.next_page || seen.has(page.next_page)) throw new Error('Incomplete billing pagination');
      seen.add(page.next_page); params.set('page',page.next_page);
    }
    throw new Error('Incomplete billing pagination');
  }
  let usd=0,input=0,output=0,requests=0;
  await Promise.all([
    read('costs',row=>{
      if(!object(row.amount)||row.amount.currency!=='usd'||typeof row.amount.value!=='number'||!Number.isFinite(row.amount.value))throw new Error('Invalid billing amount');
      usd+=row.amount.value;
    }),
    read('usage/completions',row=>{
      if(!count(row.input_tokens)||!count(row.output_tokens)||!count(row.num_model_requests))throw new Error('Invalid completion usage');
      input+=row.input_tokens; output+=row.output_tokens; requests+=row.num_model_requests;
    })
  ]);
  if(!Number.isFinite(usd)||usd<0||usd>=1e10||![input,output,requests].every(count))throw new Error('Invalid billing totals');
  return {usd:Math.round(usd*10000)/10000,input,output,requests};
}

export async function syncOpenAIProjectBilling(db:SupabaseClient,owner:string,day:string,now:Date,key:string,project:string,request:Fetcher=fetch) {
  const month=day.slice(0,7)+'-01';
  const previous=await db.from('levelupos_provider_costs').select('confirmed_usd,updated_at,source_note').eq('user_id',owner).eq('month',month).eq('provider','openai').maybeSingle();
  if(previous.error)throw new Error('Billing read failed');
  // Preserve an existing verified amount if the provider temporarily reports no data.
  const result=await readOpenAIProjectBilling(key,project,month,now,request);
  const prior=previous.data?Number(previous.data.confirmed_usd):null;
  if(prior!==null&&prior>0&&result.usd===0&&result.requests===0)throw new Error('OpenAI billing unexpectedly empty');
  const cfg=await db.from('levelupos_cost_settings').select('alerts,alert_above_usd').eq('user_id',owner).maybeSingle();
  if(cfg.error)throw new Error('Billing controls unavailable');
  const delta=Math.round((result.usd-(prior??0))*10000)/10000;
  // Alert before storing the newer total. Retry safely if persistence fails. No fake calls.
  if(cfg.data?.alerts&&delta>0&&delta>Number(cfg.data.alert_above_usd)) {
    const alert=await db.from('levelupos_cost_events').upsert({
      user_id:owner,event_id:'cost:unexpected:openai:'+month+':'+result.usd.toFixed(4),day,kind:'unexpected',
      details:{source:'OpenAI Costs API',provider_delta_usd:delta,provider_month_usd:result.usd}
    },{onConflict:'user_id,event_id',ignoreDuplicates:true});
    if(alert.error)throw new Error('Billing alert failed');
  }
  const note='OpenAI Costs API: UTC month accrued, not paid; checked '+now.toISOString()+'; completion tokens '+(result.input+result.output)+', requests '+result.requests+'. Project-filtered.';
  const saved=await db.from('levelupos_provider_costs').upsert({user_id:owner,month,provider:'openai',confirmed_usd:result.usd,source_note:note,updated_at:now.toISOString()},{onConflict:'user_id,month,provider'});
  if(saved.error)throw new Error('Billing persistence failed');
  return result;
}
