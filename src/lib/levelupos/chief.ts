import type {AgentActivity} from './agent-run-timing';
import type {BusinessDraft} from './business';
import type {PriorityFlow} from './chief-priorities';
import { AGENT_SCOPES, SCOPE_LABELS, type AgentScope } from './agent-context';
export type Scope=AgentScope|'personal';
export const agentLinks:Record<Scope,string>={sales:'/levelupos/sales',career:'/career',finance:'/finance/agent',funding:'/levelupos/funding',contracting:'/levelupos/contracts',markets:'/markets/agent',personal:'/levelupos/chief-of-staff'};
export const scopeLabel=(scope:Scope)=>scope==='personal'?'Personal':SCOPE_LABELS[scope];
export type Task={id:string;title:string;scope:Scope;due_date:string|null;priority:'normal'|'high';completed:boolean;version:number};
export type Signal={id:string;scope:Scope;title:string;reason:string;action:string;deadline:string|null;weight:number;asOf:string|null;researchOnly?:boolean;task?:Task};
export type Health={scope:AgentScope;status:'current'|'partial'|'stale'|'waiting'|'unavailable';asOf:string|null;detail:string;lastRunAt?:string|null;running?:boolean};
export type Brief={day:string;generatedAt:string;agents:Health[];priorities:Signal[];deadlines:Signal[];tasks:Task[];focus:AgentScope|null;reviewed:{id:string;title:string}[];pending:number|null;answers:{id:string;scope:AgentScope;question:string;answer:string}[];storageReady:boolean;activity?:AgentActivity[]};
export function easternDay(now=new Date()) {
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
 return ['year','month','day'].map(k=>parts.find(p=>p.type===k)?.value).join('-');
}
export function validDay(day:unknown):boolean {
 if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day))return false;
 const d=new Date(day+'T12:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===day;
}
export function addDays(day:string,n:number){const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
export function daysUntil(day:string,due:string){return (Date.parse(due+'T12:00:00Z')-Date.parse(day+'T12:00:00Z'))/86400000;}
export function health(scope:AgentScope,asOf:string|null,status:string|null,day:string,detail:string):Health {
 const age=asOf&&validDay(asOf)?daysUntil(asOf,day):null;
 return {scope,asOf:asOf&&validDay(asOf)?asOf:null,detail,status:status==='unavailable'?'unavailable':age===null?'waiting':age<0||age>(['sales','funding','contracting'].includes(scope)?2:8)?'stale':['partial','incomplete','failed'].includes(status??'')?'partial':'current'};
}
export function makeBrief(input:Omit<Brief,'priorities'|'deadlines'> & {signals:Signal[]}):Brief {
 const {signals,...rest}=input;
 const items:Signal[]=[...rest.tasks.filter(t=>!t.completed).map(t=>({id:'task:'+t.id,scope:t.scope,title:t.title,action:'Complete your task.',reason:'Your '+(t.priority==='high'?'high-priority ':'')+'saved task.',deadline:t.due_date,weight:t.priority==='high'?97:72,asOf:null,task:t})),...signals];
 const score=(s:Signal)=>{const due=s.deadline?daysUntil(rest.day,s.deadline):Infinity;
  return s.weight+(s.scope===rest.focus?25:0)+(s.researchOnly?0:due<0?1100:due===0?1000:due<=2?500:due<=7?200:0);};
 const order=(a:Signal,b:Signal)=>score(b)-score(a)||a.id.localeCompare(b.id);
 const reviewed=new Set(rest.reviewed.map(x=>x.id));
 return {...rest,priorities:items.filter(x=>!reviewed.has(x.id)).sort(order).slice(0,15),deadlines:items.filter(x=>x.deadline&&!x.researchOnly).sort((a,b)=>a.deadline!.localeCompare(b.deadline!)||order(a,b))};
}
const aliases:Record<string,Scope>={sales:'sales',business:'sales',career:'career',jobs:'career',finance:'finance',finances:'finance','personal finance':'finance',funding:'funding',grants:'funding',contracting:'contracting',contracts:'contracting','government contracting':'contracting',markets:'markets','market':'markets','stock and crypto':'markets','stock & crypto':'markets',personal:'personal'};
const findScope=(v:string):Scope|null=>Object.hasOwn(aliases,v.trim().toLowerCase())?aliases[v.trim().toLowerCase()]:null;
const agent=(s:string):AgentScope|null=>{const v=findScope(s);return v&&v!=='personal'?v:null;};
export type Command=
 | {kind:'brief'|'deadlines'|'status'|'help'}
 | {kind:'agent';scope:AgentScope}
 | {kind:'add';title:string;scope:Scope;due:string|null;priority:Task['priority']}
 | {kind:'complete'|'reopen'|'prioritize';target:string}
 | {kind:'move';target:string;due:string;priority?:'high'}
 | {kind:'focus';scope:AgentScope|null}
 | {kind:'ask';scope:AgentScope;question:string}
 | {kind:'context';scope:AgentScope;note:string}
 | {kind:'review'|'restore';id:string};
export const help='Say “Update my priorities” and I’ll guide you. Try “What should I do today?”, “Remind me to review my resume by tomorrow”, “Complete task: Review resume”, “Move task: Review resume to 2027-01-04”, “Focus on sales today”, “Ask career: Which job should I apply for?”, or “Add sales context: Focus on small law firms”. Use today, tomorrow, a weekday, a named date, or YYYY-MM-DD.';
function parseDue(s:string,day:string):string|null{
 const v=s.trim().toLowerCase().replace(/[.!?]$/,'').replace(/^on /,'');
 if(v==='today')return day;if(v==='tomorrow')return addDays(day,1);if(validDay(v))return v;
 const weekdays=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
 const weekday=v.replace(/^next /,''),w=weekdays.indexOf(weekday);
 if(w>=0){const today=new Date(day+'T12:00:00Z').getUTCDay();let delta=(w-today+7)%7;if(v.startsWith('next ')&&delta===0)delta=7;return addDays(day,delta);}
 const months=['january','february','march','april','may','june','july','august','september','october','november','december'];
 const named=v.match(/^([a-z]+) (\d{1,2})(?:st|nd|rd|th)?(?:,? (\d{4}))?$/);
 if(named){const m=months.indexOf(named[1]);if(m<0)return null;let year=named[3]?Number(named[3]):Number(day.slice(0,4));
  const make=()=>String(year).padStart(4,'0')+'-'+String(m+1).padStart(2,'0')+'-'+named[2].padStart(2,'0');
  let result=make();if(!named[3]&&result<day){year++;result=make();}return validDay(result)?result:null;}
 return null;
}
function needDue(s:string,day:string){const due=parseDue(s,day);if(!due)throw new Error('Use today, tomorrow, a weekday, a named date or YYYY-MM-DD for the deadline.');return due;}
export function parseCommand(value:string,day:string):Command {
 const s=value.trim().replace(/^(?:please\s+|hey chief[, ]+|chief[, ]+)/i,'').trim();
 if(!s||s.length>1500)throw new Error('Enter a message of up to 1,500 characters.');
 if(/^(help|what can you do)[?.!]*$/i.test(s))return {kind:'help'};
 if(/^(brief(?: me)?|daily brief|what (?:should I|do I need to) (?:do|focus on)(?: today)?|what(?:'s| is| are) my (?:top |daily )?priorit(?:y|ies)(?: today)?|show (?:my )?priorities|refresh(?: dashboard)?)[?.!]*$/i.test(s))return {kind:'brief'};
 if(/^(what are my deadlines|(?:show )?(?:my |upcoming )?deadlines|what(?:'s| is) due(?: today)?)[?.!]*$/i.test(s))return {kind:'deadlines'};
 if(/^(agent status|how are my agents doing|status|show agents)[?.!]*$/i.test(s))return {kind:'status'};
 if(/^(?:clear|reset) (?:my )?focus[.!]?$/i.test(s))return {kind:'focus',scope:null};
 let m=s.match(/^(?:focus on|prioritize) (.+?)(?: today)?[.!]?$/i);
 if(m&&agent(m[1]))return {kind:'focus',scope:agent(m[1])};
 m=s.match(/^(?:show|status of|how is|how are|give me an update on) (?:my )?(.+?)(?: agent| doing)?[?.!]*$/i);
 if(m&&agent(m[1]))return {kind:'agent',scope:agent(m[1])!};
 m=s.match(/^(?:add|update) (.+?) context(?:\s*:\s*|\s+)([\s\S]+)$/i);
 if(m){const scope=agent(m[1]);if(!scope)throw new Error('Choose one of the six agents.');return {kind:'context',scope,note:m[2].trim()};}
 m=s.match(/^(?:ask|tell|delegate to) (.+?)(?:\s*:\s*|\s+to\s+)([\s\S]+)$/i);
 if(!m)m=s.match(/^(?:ask|tell) (sales|career|finance|funding|contracting|markets|grants|jobs|contracts)\s+([\s\S]+)$/i);
 if(m){const scope=agent(m[1]);if(!scope)throw new Error('Choose one of the six agents.');return {kind:'ask',scope,question:m[2].trim()};}
 m=s.match(/^(?:add|create)\s+(?:(high(?:-priority)?)\s+)?(?:(.+?)\s+)?task(?:\s*:\s*|\s+)([\s\S]+)$/i);
 const natural=s.match(/^(?:remind me to|i need to|i have to)\s+([\s\S]+)$/i);
 if(m||natural){
  const scope=m&&m[2]?findScope(m[2]):'personal';if(!scope)throw new Error('Choose a supported scope or use “Add task: …”.');
  let title=(m?m[3]:natural![1]).trim(),due:string|null=null;
  const d=title.match(/\s+(?:due|by)\s+(.+)$/i);
  if(d){due=needDue(d[1],day);title=title.slice(0,d.index).trim();}
  if(!title||title.length>250)throw new Error('Task title must be 1–250 characters.');
  return {kind:'add',title,scope,due,priority:m?.[1]?'high':'normal'};
 }
 m=s.match(/^(complete|reopen|prioritize|mark done|i finished|i completed)\s+(?:task(?:\s*:\s*|\s+))?([\s\S]+)$/i);
 if(m)return {kind:['mark done','i finished','i completed'].includes(m[1].toLowerCase())?'complete':m[1].toLowerCase() as 'complete'|'reopen'|'prioritize',target:m[2].trim().replace(/[.!]$/,'')};
 m=s.match(/^(?:move|reschedule)\s+(?:task(?:\s*:\s*|\s+))?(.+?)\s+to\s+([\s\S]+)$/i);
 if(m)return {kind:'move',target:m[1].trim(),due:needDue(m[2],day)};
 throw new Error(help);
}
// Context for a single conversation, derived only from a successful, authenticated operation.
// A pronoun is never resolved against a guessed title or an arbitrary dashboard item.
export type ConversationContext={taskId?:string;agent?:AgentScope;awaitingDeadline?:boolean;priorityFlow?:PriorityFlow;priorityReceipt?:string[];businessDraft?:BusinessDraft};
export type Followup={message:string}|{reply:string;context?:ConversationContext};
export function resolveFollowup(value:string,context:ConversationContext,day=easternDay()):Followup{
 const s=value.trim().replace(/^(?:hey chief[, ]+|chief[, ]+|please\s+)/i,'').replace(/[.!?]+$/,'').trim();
 if(/^(?:thanks|thank you|okay|ok|got it|sounds good)$/i.test(s))return {reply:'You’re welcome. What else can I help with?'};
 if(/^(?:hello|hi|hey|good morning|good evening)$/i.test(s))return {reply:'Hi! What would you like to work on? I can brief you, update your plan, or ask an agent.'};
 if(context.awaitingDeadline&&context.taskId){
  if(/^(?:no|no deadline|no due date|not now|skip)$/i.test(s))return {reply:'No problem. I’ll leave that task without a deadline.',context:{taskId:context.taskId}};
  const due=parseDue(s.replace(/^(?:by|on) /i,''),day);
  if(due)return {message:'Move task: '+context.taskId+' to '+due};
 }
 let m=s.match(/^(?:move|reschedule|change|push|set) (?:it|that|the task|that task)(?: (?:deadline|due date))? (?:to|for|by|on) (.+)$/i);
 if(!m)m=s.match(/^(?:make it due|make that due|change the deadline to|change the due date to) (.+)$/i);
 if(m)return context.taskId?{message:'Move task: '+context.taskId+' to '+m[1]}:{reply:'Which task should I reschedule? Say its exact title and the new deadline.'};
 if(/^(?:mark (?:it|that|that task) (?:done|complete|completed)|complete (?:it|that|that task)|i (?:finished|completed) (?:it|that)|(?:it|that) is done)$/i.test(s))return context.taskId?{message:'Complete task: '+context.taskId}:{reply:'Which task did you finish? Say its exact title.'};
 if(/^(?:prioritize (?:it|that|that task)|make (?:it|that) (?:a |high |a high )?priority|make (?:it|that) high priority)$/i.test(s))return context.taskId?{message:'Prioritize task: '+context.taskId}:{reply:'Which task should I prioritize? Say its exact title.'};
 if(/^(?:reopen|undo completing) (?:it|that|that task)$/i.test(s))return context.taskId?{message:'Reopen task: '+context.taskId}:{reply:'Which completed task should I reopen?'};
 m=s.match(/^(?:ask|tell) (?:them|that agent|the agent|it) (?:to )?(.+)$/i);
 if(m)return context.agent?{message:'Ask '+context.agent+': '+m[1]}:{reply:'Which agent should I ask? Choose sales, career, finance, funding, contracting, or markets.'};
 m=s.match(/^(?:what about|how about|and) (?:my )?(.+?)(?: agent)?$/i);
 if(m&&agent(m[1]))return {message:'Show '+agent(m[1])};
 return {message:value};
}
export function matchTask(tasks:Task[],target:string){
 const t=target.trim().toLocaleLowerCase(),matches=tasks.filter(task=>task.id===target||task.title.toLocaleLowerCase()===t);
 if(matches.length!==1)throw new Error(matches.length?'Several tasks have that title. Select the exact task in the dashboard.':'Task not found. Use its exact title or select it on the dashboard.');
 return matches[0];
}
export function replyFor(command:Command,b:Brief):string {
 if(command.kind==='brief')return b.priorities.length?b.priorities.slice(0,5).map((x,i)=>`${i+1}. ${x.title} — ${x.action}${x.deadline?' (due '+x.deadline+')':''}`).join('\n'):'No active priorities in loaded reports. Check agent status for gaps.';
 if(command.kind==='deadlines')return b.deadlines.length?b.deadlines.slice(0,12).map(x=>x.deadline+' · '+x.title).join('\n'):'No deadlines in loaded records; some feeds may be incomplete.';
 if(command.kind==='status'||command.kind==='agent'){
  const scopes=command.kind==='agent'?[command.scope]:AGENT_SCOPES;
  return scopes.map(scope=>{const a=b.agents.find(x=>x.scope===scope);const top=command.kind==='agent'?b.priorities.filter(x=>x.scope===scope).slice(0,3).map(x=>x.title+' — '+x.action).join('\n'):'';return scopeLabel(scope)+': '+(a?.status??'unavailable')+(a?.asOf?' · '+a.asOf:'')+' — '+(a?.detail??'No report')+(top?'\n'+top:'');}).join('\n');
 }
 return help;
}
