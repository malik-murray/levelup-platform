import {parseCommand,validDay,type Brief,type ConversationContext,type Scope} from './chief';
import {AGENT_SCOPES} from './agent-context';
export type PriorityItem={title:string;due:string|null;scope:Scope};
export type PriorityFlow={mode:'collect'|'confirm';items:PriorityItem[]};
const prompt='Absolutely. What are your top priorities? Tell me in your own words, one at a time or as a list. Include any deadlines you know. I’ll read them back before updating your plan.';
const date='today|tomorrow|(?:next )?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|(?:january|february|march|april|may|june|july|august|september|october|november|december) \\d{1,2}(?:st|nd|rd|th)?(?:,? \\d{4})?|\\d{4}-\\d{2}-\\d{2}';
const clean=(s:string)=>s.trim().replace(/[’‘]/g,"'").replace(/^(?:(?:hey|okay|ok) chief[,: ]+|chief[,: ]+|please\s+)/i,'').replace(/^(?:can|could|would|will) you(?: please)?\s+/i,'').replace(/[.!?]+$/,'').trim();
export function normalizePriorityFlow(v:unknown):PriorityFlow|undefined{
 if(!v||typeof v!=='object')return;const x=v as Partial<PriorityFlow>;if(x.mode!=='collect'&&x.mode!=='confirm'||!Array.isArray(x.items)||x.items.length>5)return;
 const items:PriorityItem[]=[];for(const i of x.items){if(!i||typeof i.title!=='string'||!i.title.trim()||i.title.length>250||!(i.due===null||validDay(i.due))||!['personal',...AGENT_SCOPES].includes(i.scope))return;items.push({title:i.title.trim(),due:i.due,scope:i.scope});}
 if(x.mode==='confirm'&&!items.length)return;const flow={mode:x.mode,items};if(new TextEncoder().encode(JSON.stringify(flow)).length>870)return;return flow;
}
function parseItems(raw:string,day:string):PriorityItem[]{
 let s=clean(raw).replace(/^(?:(?:my (?:top |main |daily )?priorities (?:are|include)|my (?:first |top |main )?priority is|i (?:need|want|have) to|first (?:i need to|i want to))\s*[:,-]?\s*)/i,'');
 // Preserve ordinary phrases such as "research and development"; split only explicit list markers
 // or a conjunction followed by a clear action verb.
 const pieces=s.split(/(?:[;\n]+|,\s*(?=(?:and\s+)?(?:\d+[.)]|(?:first|second|third|next|finally)\b|(?:i need to |i want to )?(?:finish|complete|send|review|build|call|schedule|prepare|submit|draft|update|pay|check|contact|work on|apply|research|create|write|meet|buy|pick up|follow up)\b))|\s+and\s+(?=(?:i need to |i want to )?(?:finish|complete|send|review|build|call|schedule|prepare|submit|draft|update|pay|check|contact|work on|apply|research|create|write|meet|buy|pick up|follow up)\b))/i);
 if(pieces.length>5)throw Error('Let’s handle up to five priorities at a time. Tell me the first five.');
 return pieces.map(piece=>{
  let p=piece.trim().replace(/^[-•\d.)\s]+/,'').replace(/^(?:and\s+)?(?:(?:first|second|third|next|finally)(?:ly)?[, :]*)?(?:i (?:need|want|have) to\s+)?/i,'').trim();
  let due:string|null=null;
  const d=p.match(new RegExp('\\s+(?:(?:due|by|on|for)\\s+)?('+date+')$','i'));
  if(d){const parsed=parseCommand('Add task: fixture by '+d[1],day);if(parsed.kind==='add')due=parsed.due;p=p.slice(0,d.index).trim();}
  if(!p||p.length>250||/^(yes|no|okay|ok|sure|thanks|thank you|what|help|not sure)$/i.test(p))throw Error('Tell me a specific action or task, like “Finish my proposal tomorrow.”');
  return {title:p[0].toUpperCase()+p.slice(1),due,scope:'personal'};
 });
}
export type PriorityDecision={reply:string;context:ConversationContext}|{save:PriorityItem[]};
export function priorityConversation(raw:string,context:ConversationContext,brief:Brief):PriorityDecision|null{
 const s=clean(raw),flow=context.priorityFlow;
 const start=/^(?:(?:i (?:want|need) (?:you )?to |let's |help me )?(?:update|change|set|revise|organize|plan|manage|add to|work on|adjust) (?:my |the |today's |our )?(?:(?:daily |top )?priorities|(?:daily |today's )?plan|(?:to-do |todo |task )?list)(?:\b[\s,:-].*)?|(?:ask|prompt) me (?:about|for|what) (?:my |the )?priorities.*)$/i.test(s);
 const options=/^(?:what (?:options?|command|phrase)(?:\b.*)?|what (?:do|should|can) i (?:need to )?say.*|how (?:do|can) i (?:use|talk to|tell) (?:you|chief).*)$/i.test(s);
 if(start)return {reply:prompt,context:{priorityFlow:{mode:'collect',items:[]}}};
 if(options)return {reply:'You can just talk to me. For example, say “Update my priorities” and I’ll ask what they are. You can also say “What’s due?”, “I need to finish my report by Friday”, or “What’s on my calendar today?”'+(flow?' Let’s continue: '+(flow.mode==='confirm'?'Say save them, add another priority, start over, or cancel.':'What are your priorities?'):''),context:flow?{priorityFlow:flow}:{}};
 if(!flow)return null;
 if(/^(?:cancel|never mind|nevermind|stop updating|discard)(?: (?:it|this|the draft|priorities))?$/i.test(s))return {reply:'No problem. I discarded the draft; your saved plan is unchanged.',context:{}};
 if(/^(?:start over|reset|try again|change (?:them|the list)|replace (?:them|the list))$/i.test(s))return {reply:prompt,context:{priorityFlow:{mode:'collect',items:[]}}};
 if(/^(?:yes|yeah|yep|sure|confirm|save(?: them| it| my priorities| the list)?|go ahead|sounds good|that's right|correct|do it|add them)$/i.test(s)){
  if(flow.mode!=='confirm')return {reply:'What should I add first? Tell me the task and any deadline.',context:{priorityFlow:flow}};
  return {save:flow.items};
 }
 if(/^(?:no|not yet|nope)$/i.test(s))return {reply:'Okay. Nothing is saved yet. Tell me the revised list, say “start over,” or “cancel.”',context:{priorityFlow:{mode:'collect',items:[]}}};
 if(/^what\b|^how\b|^why\b|^can i\b/i.test(s))return {reply:'Let’s finish your plan first. Say what you want to prioritize, or say “cancel” to ask something else. No draft changes are saved yet.',context:{priorityFlow:flow}};
 try{
  const append=/^(?:also|add another|add|another priority is|and)\s+/i.test(s);
  const input=s.replace(/^(?:also|add another|add|another priority is|and)\s+/i,'');
  const list=[...(append?flow.items:[]),...parseItems(input,brief.day)];
  const items=list.filter((x,i)=>list.findIndex(y=>y.title.toLowerCase()===x.title.toLowerCase())===i);
  if(new TextEncoder().encode(JSON.stringify({mode:'confirm',items})).length>870)throw Error('That list is a little long. Tell me shorter task names or fewer items at a time.');
  if(items.length>5)throw Error('I can review five priorities at once. Say “save them” to save the current list, then add more.');
  const formatted=items.map((i,n)=>{const existing=brief.tasks.find(t=>!t.completed&&t.title.toLowerCase()===i.title.toLowerCase());return (n+1)+'. '+i.title+(i.due?' — due '+i.due:existing?.due_date?' — keep due '+existing.due_date:' — no deadline set')+(existing?' (existing task)':'');}).join('\n');
  return {reply:'Got it. Here’s what I’ll mark high priority:\n'+formatted+'\nDoes that look right? Say “save them” to update your plan, “also…” to add something, or “start over” to revise.',context:{priorityFlow:{mode:'confirm',items}}};
 }catch(e){return {reply:e instanceof Error?e.message:'Tell me one priority at a time.',context:{priorityFlow:flow}};}
}
