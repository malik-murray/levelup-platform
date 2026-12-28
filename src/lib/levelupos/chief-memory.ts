import {normalizeBusinessDraft} from './business';
import {normalizePriorityFlow,normalizePriorityReceipt} from './chief-priorities';
import {AGENT_SCOPES,type AgentScope} from './agent-context';
import {easternDay,parseCommand,resolveFollowup,scopeLabel,type Brief,type Command,type ConversationContext} from './chief';
export type MemoryRow={id:string;kind:'turn'|'note';message:string;reply:string|null;context:ConversationContext;created_at:string};
export type MemorySnapshot={available:boolean;enabled:boolean;turns:MemoryRow[];notes:MemoryRow[]};
export const historyLimit=100,noteLimit=50;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function normalizeContext(value:unknown):ConversationContext{
 if(!value||typeof value!=='object')return {};const v=value as Record<string,unknown>,c:ConversationContext={};
 if(typeof v.taskId==='string'&&uuid.test(v.taskId)){c.taskId=v.taskId;if(v.awaitingDeadline===true)c.awaitingDeadline=true;}
 if(typeof v.agent==='string'&&(AGENT_SCOPES as readonly string[]).includes(v.agent))c.agent=v.agent as AgentScope;
 const flow=normalizePriorityFlow(v.priorityFlow);if(flow)c.priorityFlow=flow;else{const receipt=normalizePriorityReceipt(v.priorityReceipt);if(receipt)c.priorityReceipt=receipt;}
 const business=normalizeBusinessDraft(v.businessDraft);if(business&&!c.priorityFlow)c.businessDraft=business;
 return c;
}
export function riskyCredential(value:string){return /\b(?:password|passcode|pin|api key|secret key|recovery code|private key|social security number|ssn|credit card number|routing number|bank account number)\s*(?:is|:|=)\s*\S/i.test(value)||/\b\d{3}-\d{2}-\d{4}\b/.test(value)||/\b(?:sk-[A-Za-z0-9_-]{16,}|\d{13,19})\b/.test(value);}
const clean=(s:string)=>s.trim().replace(/[’‘]/g,"'").replace(/^(?:(?:hey|okay|ok)\s+chief[,: ]+|chief[,: ]+|please\s+)/i,'').trim().replace(/[.!?]+$/,'').trim();
const tokens=(v:string)=>v.toLowerCase().match(/[a-z0-9]+/g)?.filter(x=>!['the','and','about','what','that','this','with','did','we','you','our','my','for','from','last','time','talk','discuss','discussed','please','chief','remember','conversation','conversations','earlier','before','tell','me'].includes(x))??[];
export type MemoryIntent={kind:'remember';note:string}|{kind:'recall';topic:string}|{kind:'notes'}|{kind:'manage'}|{kind:'forget'};
export function memoryIntent(value:string):MemoryIntent|null{
 const s=clean(value);
 const prior=s.match(/^(?:remember what (?:i told you|we (?:talked|discussed)) about|what (?:was|is) my (?:stated |saved )?(?:goal|preference) (?:for|about)) (.+)$/i);if(prior)return {kind:'recall',topic:prior[1]};
 const memo=s.match(/^(?:please )?(?:remember(?: that)?|make a note(?: that| of)?|keep in mind(?: that)?|save this(?: to (?:your )?memory)?[,:]?)\s+(.+)$/i);
 if(memo)return {kind:'remember',note:memo[1].trim()};
 if(/^(?:what do you remember(?: about me)?|what (?:have you|did you) save(?:d)?(?: about me)?|show (?:my |your )?(?:saved )?memories|what(?:'s| is) in (?:your |my )?memory)$/i.test(s))return {kind:'notes'};
 if(/^(?:forget|delete|erase|clear)(?:\s|$)/i.test(s))return {kind:'forget'};
 if(/^(?:manage|open|show) (?:my |your )?memory(?: settings)?$/i.test(s))return {kind:'manage'};
 const recap=s.match(/^(?:what do you remember about|what (?:did|have) we (?:talk(?:ed)? about|discuss(?:ed)?|cover(?:ed)?)|what did i tell you(?: about)?|do you remember what i said(?: about)?|remind me what we (?:discussed|talked about)|recap (?:our |my )?(?:last )?(?:conversation|discussion)|(?:search|recall) (?:my |our )?(?:history|conversations?))(?:\s+(?:about\s+)?(.*))?$/i);
 if(recap)return {kind:'recall',topic:(recap[1]??'').replace(/\b(?:last time|yesterday|earlier|before)\b/gi,'').trim()};
 return null;
}
export function memoryReply(intent:Exclude<MemoryIntent,{kind:'remember'}>,snapshot:MemorySnapshot):string{
 if(intent.kind==='forget'||intent.kind==='manage')return 'Open Memory in the conversation to review, pause, or delete saved notes and history. Clearing memory does not delete your tasks or agent instructions.';
 if(!snapshot.available)return 'I can’t access saved memory right now. Your current plan is still available.';
 if(!snapshot.enabled)return 'Memory is paused. Turn it on in Memory settings to use saved conversations and notes.';
 if(intent.kind==='notes')return snapshot.notes.length?'Here’s what you explicitly asked me to remember:\n'+snapshot.notes.slice(0,8).map((n,i)=>`${i+1}. ${n.message}`).join('\n')+(snapshot.notes.length>8?'\nOpen Memory to see the rest.':''):'You haven’t saved any explicit notes yet. Try “Remember that I prefer sales outreach in the mornings.”';
 const words=tokens(intent.topic), candidates=words.length?[...snapshot.notes,...snapshot.turns].map(row=>({row,score:words.filter(w=>tokens(row.message+' '+(row.reply??'')).includes(w)).length})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||b.row.created_at.localeCompare(a.row.created_at)).map(x=>x.row):snapshot.turns;
 if(!candidates.length)return words.length?'I couldn’t find a saved discussion matching '+intent.topic+'. Try a different keyword.':'I don’t have any saved conversations yet.';
 return (words.length?'Here are matching saved items:':'Here are our most recent saved exchanges:')+'\n'+candidates.slice(0,3).map(n=>n.kind==='note'?'Saved note: '+n.message:'On '+easternDay(new Date(n.created_at))+', you said “'+n.message+'”. I replied: '+(n.reply??'').slice(0,450)).join('\n\n');
}
const agentPattern='(sales|business|career|jobs|finance|finances|personal finance|funding|grants|contracting|government contracting|contracts|markets|market|stock and crypto|stock & crypto)';
const dateTail='(today|tomorrow|(?:next )?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|(?:january|february|march|april|may|june|july|august|september|october|november|december) \\d{1,2}(?:st|nd|rd|th)?(?:,? \\d{4})?|\\d{4}-\\d{2}-\\d{2})';
// Bounded intent and task resolution. Do not guess task identity, execute free-form instructions, or send external messages.
export function conversationalCommand(raw:string,context:ConversationContext,brief:Brief):{command:Command}|{reply:string;context?:ConversationContext}{
 let text=clean(raw).replace(/^(?:can|could|would|will) you(?: please)?\s+/i,'').replace(/^please\s+/i,'');
 if(!text)return {reply:'What would you like to do?'};
 if(/^(?:what(?:'s| is) first|what should i (?:do|work on) first|where should i start|why is that (?:the )?(?:priority|first))$/i.test(text)){const top=brief.priorities[0];return {reply:top?'I’d start with '+top.title+'. '+top.reason+' '+top.action+(top.deadline?' Due '+top.deadline+'.':''):'There are no active priorities in the loaded reports yet.',context:top?.task?{taskId:top.task.id}:top&&top.scope!=='personal'?{agent:top.scope}:{}};}
 if(/^(?:what(?:'s| is) (?:left|outstanding)|what tasks (?:are left|do i have|are unfinished)|show (?:me )?(?:my )?(?:open |unfinished )?tasks|how many tasks (?:do i have|are left))$/i.test(text)){const tasks=brief.tasks.filter(t=>!t.completed);return {reply:tasks.length?'You have '+tasks.length+' unfinished task'+(tasks.length===1?'':'s')+'. '+tasks.slice(0,5).map(t=>t.title+(t.due_date?' (due '+t.due_date+')':'')).join('; ')+'.':'No unfinished Chief tasks are saved.',context:tasks.length===1?{taskId:tasks[0].id}:{}};}
 if(/^(?:i prefer|my goal is|my main goal is|i usually|i tend to|i am trying to|i'm trying to|i have a meeting|i've got a meeting)\b/i.test(text))return {reply:'Got it. I can refer to this conversation while memory is on. If you want to keep that as a lasting preference, say “Remember that…”; if it needs an action, tell me what to add to your plan.',context:{}};
 // Natural single-task compound: one atomic update, not multiple guessed actions.
 const compound=text.match(/^(.*?)(?:,?\s+and\s+)(?:make (?:it|that) (?:a )?high priority|prioriti[sz]e (?:it|that))$/i);
 let high=false;
 if(compound){text=compound[1];high=true;}
 const first=resolveFollowup(text,context,brief.day);if('reply' in first)return first;text=first.message;
 if(/^(?:what(?:'s| is) on my (?:plate|agenda|schedule)(?: today)?|what (?:do i have|have i got) (?:to do|planned)(?: today)?|what (?:should i|do i need to) (?:work on|tackle|prioriti[sz]e)(?: first| today)?|give me (?:my |a )?(?:daily |morning )?(?:update|rundown|briefing)|catch me up|how(?:'s| is) my day looking|what(?:'s| is) next(?: for me)?)$/i.test(text))text='Brief me';
 if(/^(?:what(?:'s| is) (?:coming up|due soon)|what (?:do i have|have i got) coming up|what deadlines (?:do i have|are coming up)|anything (?:due|overdue)(?: soon| today)?|show (?:me )?what(?:'s| is) due)$/i.test(text))text='What are my deadlines?';
 if(/^(?:how(?:'s| is) (?:everything|it all) going|any updates from (?:my )?agents|where (?:do we|are we) stand(?:ing)?)$/i.test(text))text='Agent status';
 let m=text.match(new RegExp("^(?:any (?:news|updates)(?: on| from| with)?|what(?:'s| is) happening with|how(?:'s| is) my|update me on|how are things with) (?:my )?"+agentPattern+"(?: agent)?$","i"));
 if(m)text='Show '+m[1];
 m=text.match(new RegExp("^(?:let(?:'s| us) focus on|i want to focus on|today (?:i want to|let(?:'s| us)) focus on|make) "+agentPattern+"(?: my (?:main |top )?focus)?(?: today)?$","i"));
 if(m)text='Focus on '+m[1]+' today';
 m=text.match(new RegExp('^(?:have|get|ask) (?:the |my )?'+agentPattern+'(?: agent)? (?:to )?(.+)$','i'));
 if(m)text='Ask '+m[1]+': '+m[2];
 m=text.match(/^(?:put|add) (.+?) (?:on|to) (?:my )?(?:to-do list|todo list|task list|list|plan)(?: (?:for|by|due) (.+))?$/i);
 if(m)text='Add task: '+m[1]+(m[2]?' by '+m[2]:'');
 m=text.match(/^(?:i want to|i should|i've got to|i've gotta|i gotta|need to|don't let me forget to|make sure i) (.+)$/i);
 if(m)text='Remind me to '+m[1];
 m=text.match(new RegExp('^((?:remind me to|i need to|i have to|add (?:high[- ]priority )?(?:[a-z]+ )?task[: ]+) .+?) (?:on |for )?'+dateTail+'$','i'));
 if(m&&!/\b(?:due|by|on|for)\s*$/i.test(m[1]))text=m[1]+' by '+m[2];
 m=text.match(/^(?:i(?:'m| am) done with|i took care of|i knocked out|i(?:'ve| have) finished|i(?:'ve| have) completed) (.+)$/i);
 if(m)text='Complete task: '+m[1];
 m=text.match(/^(?:mark|check off) (.+?)(?: as)? (?:done|complete|completed)$/i);
 if(m)text='Complete task: '+m[1];
 m=text.match(/^(?:push|change) (.+?) (?:back )?(?:to|until) (.+)$/i);
 if(m)text='Move task: '+m[1]+' to '+m[2];
 m=text.match(/^(?:make|set) (.+?) (?:a |as )?(?:high priority|top priority)$/i);
 if(m)text='Prioritize task: '+m[1];
 const follow=resolveFollowup(text,context,brief.day);
 if('reply' in follow)return follow;
 try{
  let command=parseCommand(follow.message,brief.day);
  if(high){if(command.kind==='add')command={...command,priority:'high'};else if(command.kind==='move')command={...command,priority:'high'};else return {reply:'I can combine a task deadline and priority, but please give other changes one at a time.'};}
  if(['complete','reopen','prioritize','move'].includes(command.kind)&&'target' in command){
   const target=command.target,term=target.trim().toLowerCase(),exact=brief.tasks.filter(t=>t.id===target||t.title.toLowerCase()===term);
   if(exact.length===1)command={...command,target:exact[0].id};
   else if(!exact.length&&term.length>=4){const opts=brief.tasks.filter(t=>t.title.toLowerCase().includes(term));if(opts.length===1)command={...command,target:opts[0].id};else if(opts.length>1)return {reply:'I found multiple matching tasks: '+opts.slice(0,5).map(t=>t.title).join('; ')+'. Which one did you mean? Say its exact title.',context:{}};}
  }
  return {command};
 }catch{return {reply:'I didn’t catch exactly what you want to change. Should we update your priorities, check your deadlines, or talk about an agent? Say one of those in your own words. No changes made.',context:{}};}
}
