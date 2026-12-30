import {parseSchedule,runtimeScopes,type AgentActivity} from './agent-run-timing';
import {businessSignals} from './business-server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AGENT_SCOPES, type AgentScope } from './agent-context';
import { readCareerWatch } from './career-watch-server';
import { readApplications } from './career-applications-server';
import { closedStages, recommendation, stageLabel } from './career-applications';
import { readFinancePreview } from './finance-agent-server';
import { financeMoney } from './finance-agent';
import { readFunding } from './funding-server';
import { fundingState } from './funding';
import { readContracts } from './contracts-server';
import { contractState } from './contracts';
import { readMarketPreview } from './market-agent-server';
import { followUpAt, type Prospect } from './sales';
import { easternDay, health, makeBrief, type Brief, type Health, type Signal, type Task } from './chief';
// Bounded preferences preserve deadline tiers, eligibility and research-only gates.
function preference(rows:{category:string;review_status:string}[],category:string){
 const decisions=rows.filter(x=>x.category===category&&['saved','dismissed'].includes(x.review_status))
 return decisions.length<3?0:Math.round(4*decisions.reduce((n,x)=>n+(x.review_status==='saved'?1:-1),0)/(decisions.length+2))
}
type Output={health:Health;signals:Signal[]};
export const taskFields='id,title,scope,due_date,priority,completed,version';
const down=(scope:AgentScope):Output=>({health:{scope,status:'unavailable',asOf:null,detail:'Feed unavailable. Open the agent to verify.'},signals:[]});
const bounded=(loaded:number,total:number)=>loaded<total?` · ${loaded}/${total} loaded; coverage limited`:'';
export async function readChief(db:SupabaseClient,userId:string,now=new Date()):Promise<Brief>{
 const day=easternDay(now);
 const sales=async():Promise<Output>=>{
  const [leads,touches,run]=await Promise.all([
   db.from('levelupos_sales_prospects').select('id,title,fit,rank,created_at',{count:'exact'}).eq('user_id',userId).eq('stage','new').order('created_at',{ascending:false}).order('rank').limit(5),
   db.from('levelupos_sales_prospects').select('id,title,stage,touches',{count:'exact'}).eq('user_id',userId).eq('stage','contacted').order('updated_at',{ascending:true}).limit(200),
   db.from('levelupos_sales_research_runs').select('run_date,status,started_at,finished_at').eq('user_id',userId).order('run_date',{ascending:false}).limit(1).maybeSingle()
  ]);
  if(leads.error||touches.error||run.error)throw new Error('Sales unavailable');
  const asOf=run.data?.run_date??null;
  const signals:Signal[]=(leads.data??[]).map(p=>({id:'sales:new:'+p.id,scope:'sales',title:'Review prospect: '+p.title,reason:'Reported fit '+p.fit,action:'Verify fit and approve a draft before contacting.',deadline:null,weight:65+Math.min(10,Number.parseInt(p.fit,10)||0),asOf:p.created_at?.slice(0,10)??asOf}));
  for(const p of touches.data??[]){if(!Array.isArray(p.touches))continue;const due=followUpAt(p as Pick<Prospect,'stage'|'touches'>);if(due)signals.push({id:'sales:follow:'+p.id+':'+p.touches.length,scope:'sales',title:'Follow up: '+p.title,reason:'CRM cadence; check current status and opt-outs.',action:'Review the draft in Sales; log contact only after it occurs.',deadline:easternDay(new Date(due)),weight:84,asOf});}
  const count=signals.filter(s=>s.deadline&&s.deadline<=day).length;
  const business=await businessSignals(db,userId,day).catch(()=>[]);signals.push(...business);
  return {health:{...health('sales',asOf,run.data?.status??null,day,`${leads.count??0} new prospects · ${count} follow-ups due in loaded records`+bounded(touches.data?.length??0,touches.count??0)+(business.length?' · '+business.length+' business actions':'')),lastRunAt:run.data?.finished_at??run.data?.started_at??null,running:run.data?.status==='running'},signals};
 };
 const career=async():Promise<Output>=>{
  const [r,tracker]=await Promise.all([readCareerWatch(db,userId,100),readApplications(db,userId).catch(()=>null)]),asOf=r.latest?.runDate??null;
  const active=tracker?.applications.filter(a=>!closedStages.includes(a.stage))??[];
  const tracked=new Set(tracker?.applications.map(a=>a.usajobs_id)??[]);
  const appSignals:Signal[]=active.filter(a=>a.stage!=='considering').map(a=>({id:'career:application:'+a.id,scope:'career',title:(a.stage==='referred'?'Prepare for potential interview: ':a.stage==='interview_scheduled'?'Prepare for interview: ':a.followup_on&&a.followup_on<=day?'Follow up: ':'Check application: ')+a.title,reason:[a.agency,stageLabel[a.stage]].filter(Boolean).join(' · '),action:recommendation(a)+' Open Career → My applications to log updates.',deadline:a.stage==='interview_scheduled'?a.interview_on??a.followup_on:a.followup_on,weight:a.stage==='interview_scheduled'?99:a.stage==='referred'?93:a.followup_on&&a.followup_on<=day?91:65,asOf:a.status_date}));
  const traction=new Set((tracker?.applications??[]).filter(a=>a.agency&&['referred','interview_scheduled','interviewed','offer','hired'].includes(a.stage)).map(a=>a.agency.trim().toLowerCase()));
  const jobSignals:Signal[]=r.jobs.filter(j=>!tracked.has(j.control)&&!['applied','submitted','interview','offered','hired'].includes(j.stage.toLowerCase())).map(j=>({id:'career:'+j.control,scope:'career',title:'Review job: '+j.title,reason:j.agency+' · '+j.ladder+(j.score!==null?' · reported fit '+j.score+'/100':''),action:'Confirm eligibility, closing time and application package in USAJOBS.',deadline:j.deadline.length===10?j.deadline:easternDay(new Date(j.deadline)),weight:66+(j.score??0)/5+(traction.has(j.agency.trim().toLowerCase())?3:0),asOf}));
  return {health:{...health('career',asOf,r.latest?.fullCoverage?'complete':'incomplete',day,r.total+' open tracked jobs'+bounded(r.jobs.length,r.total)+(tracker?' · '+active.length+' active applications · '+active.filter(a=>a.stage==='referred').length+' referred':' · application tracker unavailable')),lastRunAt:r.latest?.checkedAt??null},signals:[...appSignals,...jobSignals]};
 };
 const finance=async():Promise<Output>=>{
  const [r,queue]=await Promise.all([readFinancePreview(db,userId),Promise.resolve().then(()=>db.from('levelupos_transaction_review').select('id',{count:'exact',head:true}).eq('user_id',userId).is('removed_at',null)).catch(()=>({error:true,count:null}))]),asOf=r?.reportDate??null;
  const count=queue.error?null:queue.count??0;
  const spendingUp=r?.status==='complete'&&r.priorSpending!==null&&r.priorSpending>0&&r.currentSpending!==null&&r.currentSpending>r.priorSpending*1.1;
  const detail=(r?'Dated '+r.status+' coverage'+(r.currentSpending!==null?' · MTD posted spending '+financeMoney(r.currentSpending):'')+(r.netWorth!==null?' · tracked net worth '+financeMoney(r.netWorth):''):'No report yet')+(count!==null?' · '+count+' transactions waiting for review':'');
  const signals:Signal[]=r&&r.status!=='unavailable'?[{id:'finance:'+asOf,scope:'finance',title:'Review personal finance report',reason:spendingUp?'Reported spending increased over 10%. Check date coverage.':'Saved '+r.reportDate+' report, not live balances.',action:'Review spending, cash-flow coverage and the finance agent’s actions.',deadline:null,weight:spendingUp?80:76,asOf}]:[];
  if(count)signals.unshift({id:'finance:review-inbox',scope:'finance',title:'Review '+count+' bank transaction'+(count===1?'':'s'),reason:'New bank activity is waiting outside your ledger.',action:'Open Finance → Review inbox to verify names and categories before saving.',deadline:null,weight:99,asOf:day});
  return {health:{...health('finance',asOf,r?.status??null,day,detail),lastRunAt:r?.checkedAt??null},signals};
 };
 const funding=async():Promise<Output>=>{
  const r=await readFunding(db,userId),asOf=r.latest?.run_date??null;
  const active=r.opportunities.filter(x=>x.review_status!=='dismissed'&&fundingState(x,now)!=='closed');
  return {health:{...health('funding',asOf,r.latest?.status??null,day,active.length+' active loaded opportunities'+bounded(r.opportunities.length,r.total)),lastRunAt:r.latest?.checked_at??null},signals:active.map(x=>({id:'funding:'+x.program_key,scope:'funding',title:'Review funding: '+x.title,reason:x.sponsor+' · reported fit '+x.fit_score+'/100',action:fundingState(x,now)==='ready'?'Confirm requirements before preparing an application.':'Recheck eligibility, terms and source.',deadline:x.deadline,weight:55+x.fit_score/5+preference(r.opportunities,x.category),asOf:x.checked_at.slice(0,10)}))};
 };
 const contracts=async():Promise<Output>=>{
  const r=await readContracts(db,userId),asOf=r.latest?.run_date??null;
  const active=r.opportunities.filter(x=>x.review_status!=='dismissed'&&contractState(x,now)!=='closed');
  return {health:{...health('contracting',asOf,r.latest?.status??null,day,active.length+' active loaded notices'+bounded(r.opportunities.length,r.total)),lastRunAt:r.latest?.checked_at??null},signals:active.map(x=>{const researchOnly=contractState(x,now)==='research';return {id:'contracting:'+x.contract_key,scope:'contracting',title:(researchOnly?'Research only: ':'Review notice: ')+x.title,reason:x.buyer+' · reported fit '+x.fit_score+'/100',action:researchOnly?'Market intelligence only; do not pursue a bid.':'Verify eligibility, notice and independent agency ethics guidance before pursuit.',deadline:researchOnly?null:x.deadline,weight:researchOnly?20:50+x.fit_score/5+preference(r.opportunities,x.category),asOf:x.checked_at.slice(0,10),researchOnly};})};
 };
 const markets=async():Promise<Output>=>{
  const r=await readMarketPreview(db,userId),asOf=r.reportDate;
  const swing=r.status==='complete'&&r.tickers.some(t=>t.change!==null&&Math.abs(t.change)>=5);
  return {health:{...health('markets',asOf,r.status,day,r.coveredCount+'/'+r.watchlistCount+' watchlist assets covered; dated prices'),lastRunAt:r.checkedAt??null},signals:asOf&&r.status!=='unavailable'?[{id:'markets:'+asOf,scope:'markets',title:'Review stock & crypto briefing',reason:swing?'A preview asset moved at least 5% this week. Verify dated prices.':'Dated report '+asOf+' · finance coverage '+(r.financeStatus??'unknown'),action:'Review the source briefing and risk conditions; no trade or transfer authorized.',deadline:null,weight:swing?49:45,asOf}]:[]};
 };
 const [feeds,storage,questions,learning,schedules]=await Promise.all([
  Promise.allSettled([sales(),career(),finance(),funding(),contracts(),markets()]),
  Promise.allSettled([
   db.from('levelupos_chief_tasks').select(taskFields,{count:'exact'}).eq('user_id',userId).order('completed').order('due_date',{ascending:true,nullsFirst:false}).order('id').limit(500),
   db.from('levelupos_chief_focus').select('scope').eq('user_id',userId).eq('day',day).maybeSingle(),
   db.from('levelupos_chief_reviews').select('signal_id,title').eq('user_id',userId).eq('day',day).limit(500)
  ]),
  Promise.allSettled([
   db.from('levelupos_agent_questions').select('id',{count:'exact',head:true}).eq('user_id',userId).eq('status','pending'),
   db.from('levelupos_agent_questions').select('id,scope,question,answer').eq('user_id',userId).eq('status','answered').not('chief_request_id','is',null).order('answered_at',{ascending:false}).limit(5)
  ]),
  Promise.resolve().then(()=>db.from('levelupos_agent_progress').select('agent,boost').eq('user_id',userId).eq('day',day)).catch(()=>null),
  Promise.resolve().then(()=>db.from('levelupos_agent_run_schedule').select('scope,state,cadence,next_run_at,last_check_at,verified_at').eq('user_id',userId)).catch(()=>null)
 ]);
 const result=feeds.map((r,i)=>r.status==='fulfilled'?r.value:down(AGENT_SCOPES[i]));
 const known=(schedules&&!schedules.error?schedules.data??[]:[]).map(parseSchedule).filter(x=>x!==null);
 const activity:AgentActivity[]=runtimeScopes.flatMap(scope=>{const h=result.find(f=>f.health.scope===scope)?.health,s=known.find(x=>x.scope===scope)??null;return h||s?[{scope,lastRunAt:h?.lastRunAt??null,running:h?.running,schedule:s}]:[];});
 const [tasks,focus,reviews]=storage,[pending,answers]=questions;
 const rows=tasks.status==='fulfilled'&&!tasks.value.error?(tasks.value.data??[]) as Task[]:[];
 const storageReady=storage.every(r=>r.status==='fulfilled'&&!r.value.error)&&tasks.status==='fulfilled'&&tasks.value.count===rows.length;
 return makeBrief({day,generatedAt:now.toISOString(),agents:result.map(r=>r.health),activity,signals:result.flatMap(r=>r.signals).map(s=>{
  const boost=learning?.data?.find(row=>row.agent===s.scope)?.boost??0;
  return boost&&!s.researchOnly?{...s,weight:s.weight+boost}:s;
 }),tasks:rows,
 focus:focus.status==='fulfilled'&&!focus.value.error?(focus.value.data?.scope??null) as AgentScope|null:null,
 reviewed:reviews.status==='fulfilled'&&!reviews.value.error?(reviews.value.data??[]).map(r=>({id:r.signal_id,title:r.title})):[],
 pending:pending.status==='fulfilled'&&!pending.value.error?pending.value.count:null,
 answers:answers.status==='fulfilled'&&!answers.value.error?(answers.value.data??[]) as Brief['answers']:[],storageReady});
}

