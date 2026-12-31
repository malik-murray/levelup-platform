// Small, read-only projection of scheduler metadata; never starts an agent.
export const runtimeScopes=['sales','career','finance','funding','contracting','markets','design','development','usage','workout'] as const;
export type RuntimeScope=typeof runtimeScopes[number];
export type ScheduleState='scheduled'|'paused'|'on_demand'|'unavailable';
export type AgentSchedule={scope:RuntimeScope;state:ScheduleState;nextAt:string|null;lastCheckAt:string|null;verifiedAt:string;cadence:'daily'|'weekly'|'hourly'|null};
export type AgentActivity={scope:RuntimeScope;lastRunAt:string|null;running?:boolean;schedule:AgentSchedule|null};
const iso=(v:unknown):string|null=>typeof v==='string'&&v.includes('T')&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():null;
export function parseSchedule(value:unknown):AgentSchedule|null {
  if(!value||typeof value!=='object')return null;
  const r=value as Record<string,unknown>,scope=r.scope as RuntimeScope,state=r.state as ScheduleState;
  if(!runtimeScopes.includes(scope)||!['scheduled','paused','on_demand','unavailable'].includes(state))return null;
  const verifiedAt=iso(r.verified_at);if(!verifiedAt)return null;
  const cadence=r.cadence==='daily'||r.cadence==='weekly'||r.cadence==='hourly'?r.cadence:null;
  const nextAt=state==='scheduled'?iso(r.next_run_at):null;
  return {scope,state,nextAt,lastCheckAt:iso(r.last_check_at),verifiedAt,cadence};
}
export const runtimeNames:Record<RuntimeScope,string>={sales:'Sales & business',career:'Career',finance:'Personal finance',funding:'Grants & funding',contracting:'Government contracting',markets:'Stock & crypto',design:'Design & UX',development:'Development',usage:'Cost & usage',workout:'Workout'};
export const runtimeLinks:Record<RuntimeScope,string>={sales:'/levelupos/sales',career:'/career',finance:'/finance/agent',funding:'/levelupos/funding',contracting:'/levelupos/contracts',markets:'/markets/agent',design:'/dashboard?view=Agents#design-agent',development:'/levelupos/development',usage:'/levelupos/performance',workout:'/fitness/workout-generator'};
const MAX_AGE=48*3600000;
const parts=(ms:number)=>Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(ms).map(p=>[p.type,p.value]));
const localEpoch=(ms:number)=>{const p=parts(ms);return Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second);};
function advance(ms:number,cadence:AgentSchedule['cadence']):number|null {
  if(cadence==='hourly')return ms+3600000;
  if(cadence!=='daily'&&cadence!=='weekly')return null;
  const target=localEpoch(ms)+(cadence==='daily'?1:7)*86400000;
  let candidate=target;for(let i=0;i<3;i++)candidate+=target-localEpoch(candidate);
  return localEpoch(candidate)===target?candidate:null;
}
export function runTiming(activity:AgentActivity,now:number) {
  const last=iso(activity.lastRunAt),lastMs=last?Date.parse(last):null,s=activity.schedule;
  const fresh=!!s&&now-Date.parse(s.verifiedAt)<=MAX_AGE&&Date.parse(s.verifiedAt)<=now+300000;
  let next=fresh&&s?.state==='scheduled'&&s.nextAt?Date.parse(s.nextAt):null;
  // A report after the expected start lets us calculate the following occurrence.
  // If no report arrived, retain the elapsed expectation instead of silently resetting it.
  if(next!==null&&lastMs!==null&&lastMs>=next){for(let i=0;i<8&&next!==null&&lastMs>=next;i++)next=advance(next,s?.cadence??null);}
  if(next!==null&&lastMs!==null&&lastMs>=next)next=null;
  const status=activity.running?'Running':!s||!fresh?'Schedule not verified':s.state==='paused'?'Paused':s.state==='on_demand'?'On demand':s.state==='unavailable'||next===null?'Schedule not verified':next<=now?'Awaiting update':'Scheduled';
  const remaining=next!==null?Math.max(0,next-now):null;
  const progress=next!==null&&lastMs!==null&&next>lastMs?Math.max(0,Math.min(100,(now-lastMs)/(next-lastMs)*100)):null;
  return {last,next,status,remaining,progress,verifiedAt:s?.verifiedAt??null,lastCheckAt:s?.lastCheckAt??null};
}
export function remainingLabel(ms:number) {
  const minutes=Math.max(0,Math.ceil(ms/60000)),days=Math.floor(minutes/1440),hours=Math.floor(minutes%1440/60),mins=minutes%60;
  return days?days+'d '+hours+'h':hours?hours+'h '+mins+'m':mins+'m';
}
