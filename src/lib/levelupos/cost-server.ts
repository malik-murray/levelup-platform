import type { SupabaseClient } from '@supabase/supabase-js';
import type OpenAI from 'openai';
import { randomUUID } from 'node:crypto';
import { getServiceRoleSupabase } from '@/lib/auth/getAuthenticatedUser';
import { agentBackend } from './client';
import { recordResponse, workoutEvents, type Agent } from './usage-server';
import { serviceSpend, parseCostSnapshot } from './costs';
import { syncOpenAIProjectBilling } from './openai-billing';
import { reconcileServices, appRecurring, combineRecurring } from './cost-overview';

export const costDay = (date = new Date()) =>
  new Intl.DateTimeFormat('sv-SE', {timeZone: 'America/New_York'}).format(date);
export function costOwner() {
  const value = (process.env.LEVELUPOS_COST_OWNER_ID || process.env.LEVELUPOS_GMAIL_OWNER_ID ||
    process.env.LEVELUPOS_SALES_RESEARCH_OWNER_ID || '').trim();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) ? value : null;
}
export class PaidAIBlocked extends Error {
  constructor() { super('Paid AI is paused in Cost & Usage settings.'); }
}
// Zero-spend switch: fail closed on an unavailable cost configuration rather than start untracked model requests.
export async function assertPaidAllowed(db: SupabaseClient, userId: string) {
  const {data, error} = await db.from('levelupos_cost_settings')
    .select('block_paid').eq('user_id', userId).maybeSingle();
  if (error) throw new Error('Cost controls unavailable; model request not started.');
  if (data?.block_paid) throw new PaidAIBlocked();
}
export function chatUsage(body: OpenAI.Chat.Completions.ChatCompletion) {
  return {
    model: body.model, service_tier: body.service_tier,
    usage: {input_tokens: body.usage?.prompt_tokens, output_tokens: body.usage?.completion_tokens,
      input_tokens_details: {cached_tokens: body.usage?.prompt_tokens_details?.cached_tokens}},
    output: [],
  };
}
export async function meteredChat(
  owner: string, agent: Agent, client: OpenAI,
  params: OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming,
) {
  const db = getServiceRoleSupabase();
  await assertPaidAllowed(db, owner);
  const attempt = randomUUID(), day = costDay();
  let body: OpenAI.Chat.Completions.ChatCompletion;
  try {
    body = await client.chat.completions.create(params, {maxRetries: 0});
  } catch (error) {
    // A timeout or HTTP error is not evidence of zero usage.
    await recordResponse(db, owner, agent, day, 'chat-attempt:'+attempt, params.model, null);
    throw error;
  }
  await recordResponse(db, owner, agent, day, 'chat:'+body.id, params.model, chatUsage(body));
  return body;
}
// Shared news analysis can only run paid AI when a verified deployment owner is configured.
// LangChain exposes raw usage metadata; no article or prompt is persisted.
export async function recordNewsUsage(owner: string, key: string, raw: {
  id?: string; usage_metadata?: {input_tokens?: number; output_tokens?: number; input_token_details?: {cache_read?: number}};
  response_metadata?: {model_name?: string; service_tier?: string};
}) {
  await recordResponse(getServiceRoleSupabase(),owner,'news',costDay(),'news:'+key,'gpt-4o-mini',{
    model: raw.response_metadata?.model_name || 'gpt-4o-mini',
    service_tier: raw.response_metadata?.service_tier,
    usage:{input_tokens:raw.usage_metadata?.input_tokens,output_tokens:raw.usage_metadata?.output_tokens,
      input_tokens_details:{cached_tokens:raw.usage_metadata?.input_token_details?.cache_read}},
    output:[],
  });
}
export async function syncRailwayUsage(db: SupabaseClient, owner: string) {
  const result = await agentBackend('jobs?user_id='+encodeURIComponent(owner));
  if (!Array.isArray(result.usage)) throw new Error('Railway did not return usage data');
  const events = workoutEvents(owner,result.usage);
  if (events.length) {
    const {error} = await db.from('levelupos_agent_usage')
      .upsert(events,{onConflict:'user_id,agent,event_key',ignoreDuplicates:true});
    if (error) throw new Error('Railway usage sync failed');
  }
  return {events:events.length, active:Array.isArray(result.jobs)&&result.jobs.some((j:{status:string})=>j.status==='queued'||j.status==='running')};
}
// Enrich the existing private report, without any extra provider requests or new credentials.
export async function enrichDailyCostReport(db:SupabaseClient,owner:string,day:string) {
  const month=day.slice(0,7)+'-01',id='cost:daily:'+day;
  const event=await db.from('levelupos_cost_events').select('details').eq('user_id',owner).eq('event_id',id).maybeSingle();
  if(event.error)throw new Error('Cost report read failed');
  if(!event.data||event.data.details?.summary_version===2&&event.data.details?.finance_snapshot_date===day)return;
  const [tx,cat,accounts,connections,invoice,snapshot,recurring]=await Promise.all([
    db.from('transactions').select('id,account_id,date,name,person,amount,category_id,is_transfer,transfer_group_id,pending,removed_at,iso_currency_code,plaid_transaction_id',{count:'exact'}).eq('user_id',owner).gte('date',month).lte('date',day).order('date',{ascending:false}).limit(1000),
    db.from('categories').select('id,name,type').eq('user_id',owner),
    db.from('accounts').select('id,name,type,plaid_item_id').eq('user_id',owner),
    db.from('plaid_items').select('id,institution_id').eq('user_id',owner),
    db.from('levelupos_provider_costs').select('provider,confirmed_usd,source_note').eq('user_id',owner).eq('month',month),
    db.from('levelupos_cost_finance_snapshots').select('report_date,services').eq('user_id',owner).gte('report_date',month).lte('report_date',day).order('report_date',{ascending:false}).limit(1).maybeSingle(),
    db.from('recurring_items').select('merchant_name,category_id,frequency,expected_amount,next_expected_date').eq('user_id',owner).eq('active',true).eq('confirmed_by_user',true),
  ]);
  const partial=!!(tx.error||cat.error||accounts.error||connections.error||invoice.error||snapshot.error||recurring.error||(tx.count??0)>(tx.data?.length??0));
  const snap=snapshot.data?parseCostSnapshot(snapshot.data.services):null;
  const observed=reconcileServices(serviceSpend(tx.data??[],cat.data??[],accounts.data??[],connections.data??[]),
    combineRecurring(snap,appRecurring(recurring.data??[],cat.data??[],snap)),invoice.data??[]);
  const details={...event.data.details,summary_version:2,posted_month_usd:observed.posted,
    technology_month_usd:observed.technology,personal_month_usd:observed.personal,recurring_month_usd:observed.recurring,
    matched_services:observed.matched,unverified_providers:observed.unknown,reconciled_invoices:observed.invoiceCount,
    finance_snapshot_date:snapshot.data?.report_date??null,openai_accrued_usd:observed.rows.find(r=>r.key==='openai')?.invoice??null,partial};
  const result=await db.from('levelupos_cost_events').update({details}).eq('user_id',owner).eq('event_id',id);
  if(result.error)throw new Error('Cost report enrichment failed');
}
export async function runCostMonitor(db: SupabaseClient, now = new Date()) {
  const owner = costOwner();
  const day = costDay(now);
  if (owner) {
    // Never embed private account identifiers into the repository.
    const {error} = await db.from('levelupos_cost_settings')
      .upsert({user_id:owner},{onConflict:'user_id',ignoreDuplicates:true});
    if (error) throw new Error('Cost monitor owner not configured');
  }
  let syncFailed = false;
  const hour = Number(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'2-digit',hourCycle:'h23'}).format(now));
  // Use the existing minute cron, polling provider billing every ten minutes; provider publication can lag.
  const minute = Number(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',minute:'2-digit'}).format(now));
  if (owner && process.env.OPENAI_ADMIN_API_KEY && minute%10===0) {
    try {
      await syncOpenAIProjectBilling(db,owner,day,now,process.env.OPENAI_ADMIN_API_KEY,process.env.LEVELUPOS_OPENAI_PROJECT_ID??'');
    } catch {
      syncFailed=true;
      const cfg=await db.from('levelupos_cost_settings').select('alerts').eq('user_id',owner).maybeSingle();
      if(!cfg.error&&cfg.data?.alerts) await db.from('levelupos_cost_events').upsert({
        user_id:owner,event_id:'cost:sync_failure:openai:'+day,day,kind:'sync_failure',
        details:{source:'OpenAI Costs API',message:'Provider totals may be stale'}
      },{onConflict:'user_id,event_id',ignoreDuplicates:true});
    }
  }
  if (owner && process.env.LEVELUPOS_AGENTOS_URL && process.env.LEVELUPOS_AGENTOS_KEY) {
    const {data: watch,error: watchError}=await db.from('levelupos_cost_railway_watch')
      .select('watch_until,checked_day').eq('user_id',owner).maybeSingle();
    if(watchError)throw new Error('Railway watch state unavailable');
    const active=!!watch?.watch_until&&Date.parse(watch.watch_until)>now.getTime();
    const evening=hour>=21&&watch?.checked_day!==day;
    if(active||evening) try {
      const sync=await syncRailwayUsage(db,owner);
      const saved=await db.from('levelupos_cost_railway_watch').upsert({
        user_id:owner,watch_until:sync.active?(active?watch.watch_until:new Date(now.getTime()+600000).toISOString()):null,
        ...(evening?{checked_day:day}:{})
      },{onConflict:'user_id'});
      if(saved.error)throw new Error('Watch state unavailable');
    } catch {
      syncFailed = true;
      // Record the failed evening reconciliation once; avoid keeping a failing host awake.
      if(evening) await db.from('levelupos_cost_railway_watch').upsert({user_id:owner,checked_day:day},{onConflict:'user_id'});
      const {data: settings,error: settingError} = await db.from('levelupos_cost_settings')
        .select('alerts').eq('user_id',owner).maybeSingle();
      if (settingError) throw new Error('Cost settings unavailable');
      if (settings?.alerts) {
        const {error} = await db.from('levelupos_cost_events').upsert({
          user_id:owner,event_id:'cost:sync_failure:'+day,day,kind:'sync_failure',agent:'manager',
          details:{source:'Railway',message:'Usage sync unavailable; totals may be incomplete'}
        },{onConflict:'user_id,event_id',ignoreDuplicates:true});
        if(error) throw new Error('Unable to record Railway usage sync failure');
      }
    }
  }
  const chargeCheck = await db.rpc('levelupos_cost_check_charges');
  if (chargeCheck.error) throw new Error('Posted service charge check failed');
  if (hour >= 21) {
    // Short circuit if the day's report already exists; SQL guards duplicate/concurrent runs.
    const {error,data} = await db.rpc('levelupos_cost_daily');
    if (error) throw new Error('Daily cost report failed');
    const minute=Number(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',minute:'2-digit'}).format(now));
    if(owner && typeof data==='number' && (data>0||minute%15===0)) {
      try { await enrichDailyCostReport(db,owner,day); } catch {console.warn('Cost report coverage unavailable');}
    }
  }
  return {syncFailed};
}
