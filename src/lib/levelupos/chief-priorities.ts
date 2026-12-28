import {parseCommand,validDay,type Brief,type ConversationContext,type Scope} from './chief';
import {AGENT_SCOPES} from './agent-context';
export type PriorityItem={title:string;due:string|null;scope:Scope};
// A new revision rejects legacy, potentially misinterpreted drafts. Saved tasks/history remain intact.
export type PriorityFlow={version:2;mode:'collect'|'confirm';items:PriorityItem[]};
const prompt='Absolutely. What are your top priorities? Tell me in your own words, one at a time or as a list. Include any deadlines you know. I’ll read them back before updating your plan.';
const date='today|tomorrow|(?:next )?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|(?:january|february|march|april|may|june|july|august|september|october|november|december) \\d{1,2}(?:st|nd|rd|th)?(?:,? \\d{4})?|\\d{4}-\\d{2}-\\d{2}';
const action='(?:finish|complete|send|review|build|call|schedule|prepare|submit|draft|update|pay|check|contact|work|apply|research|create|write|meet|buy|pick|drop|follow|reach|take|get|make|go|visit|read|study|practice|exercise|train|cook|clean|organize|plan|file|book|confirm|cancel|reschedule|attend|help|arrange|email|text|message|deliver|bring|sign|renew|order|return|fix|solve|learn|set|start|continue|finalize|handle|reply|respond|discuss|talk|look|save|print|upload|download|collect|drive|walk|run|transfer|track|test|deploy|design|implement|analyze|compare|find|shop|wash|mow|watch|remember|rest|sleep|pack|register|log|record|edit|categorize|reconcile|open|close|sort|budget|investigate|prioritize|prepare|figure out|catch up|check in|pick up|drop off|reach out|follow up)';
const actionStart=new RegExp('^'+action+'\\b','i');
const clean=(s:string)=>s.trim().replace(/[’‘]/g,"'").replace(/^(?:(?:hey|okay|ok) chief[,: ]+|chief[,: ]+|please\s+)/i,'').replace(/^(?:can|could|would|will) you(?: please)?\s+/i,'').replace(/[.!?]+$/,'').trim();
const key=(s:string)=>s.toLowerCase().replace(/[’']/g,'').replace(/\b(?:the|a|an)\b/g,' ').replace(/[^a-z0-9]+/g,' ').trim();
const flowOf=(items:PriorityItem[]=[]):PriorityFlow=>({version:2,mode:items.length?'confirm':'collect',items});
const ACK=/^(?:(?:thank(?:s| you)(?: (?:so much|very much|a lot|again))?|appreciate (?:it|that|you)|(?:i )?appreciate it|okay|ok|all right|alright|got it|cool|great|nice|awesome|perfect|no problem|sounds good|mm+hmm+|uh huh|uh|um|yeah|yep|right|sure)(?:[, ]+(?:chief|man|bro|thanks|thank you|so much|okay|ok|all right|alright|yeah|great))*)$/i;
// Only whole affirmative utterances may commit. Never match part of a sentence (e.g., "don't save them").
export function isPriorityConfirmation(raw:string){
 const s=clean(raw);
 if(/^(?:update|change|set|edit|revise|organize|plan|manage|adjust) (?:my |our |the |today's )?(?:priorities|plan|list)\b/i.test(s))return false;
 if(/^(?:yes|yeah|yep|sure)[, ]+please$/i.test(s))return true;
 const t=s.toLowerCase().replace(/[,;:]+/g,' ').replace(/\s+/g,' ').trim()
  .replace(/^(?:(?:all right|alright|okay|ok|yes|yeah|yep|sure|sounds good|that's right|correct|perfect|great|please)\s+)+/,'')
  .replace(/\s+(?:please|chief|thanks|thank you)$/,'');
 return /^(?:yes(?: please)?|confirm(?: (?:it|them|those|the list|my priorities))?|that's right|correct|go ahead(?: (?:and )?(?:you can )?(?:add|save|put|submit|update|confirm) (?:them|those|these|both|it|this|that|the list|my priorities|the priorities)(?: (?:now|please|(?:on|to) (?:my |our |the )?(?:dashboard|plan|list)))?)?|(?:you can |please )?(?:add|save|put|submit|update|confirm) (?:them|those|these|both|it|this|that|the list|my priorities|the priorities)(?: (?:now|please|(?:on|to) (?:my |our |the )?(?:dashboard|plan|list)))?|do it|that's (?:good|fine|correct)|those are (?:right|correct))$/.test(t);
}
const question=/^(?:what|where|when|who|why|how|are|were|was|is|am|did|does|do|can|could|would|will|have|has|had|should|may)\b/i;
const unclear=/^(?:no\b|not\b|don't\b|never\b|stop\b|well\b|hey\b|hello\b|hi\b|sorry\b|actually\b|i (?:am|was|think|know|said|mean|guess|feel|like)\b|you\b|we\b|they\b|he\b|she\b|it\b|that's\b|that is\b|this is\b)/i;
function taskTitle(s:string,explicit=false){
 return !!s&&s.length<=250&&!/^(?:add|also|another|new priority|another priority|one more|priority|task|call it|name it)$/i.test(s)&&!/^(?:go ahead|come on|get out of here|hold on|wait a minute|give me a second|let me see|look at that|what a game|add (?:those|them|both))\b/i.test(s)&&!ACK.test(s)&&!isPriorityConfirmation(s)&&!question.test(s)&&!unclear.test(s)&&(explicit||s.split(/\s+/).length>=2&&actionStart.test(s))&&!/^(?:to|on|in|for) (?:my |our |the )?(?:dashboard|plan|list|priority list)$/i.test(s);
}
export function normalizePriorityFlow(v:unknown):PriorityFlow|undefined{
 if(!v||typeof v!=='object')return;const x=v as Partial<PriorityFlow>;if(x.version!==2||(x.mode!=='collect'&&x.mode!=='confirm')||!Array.isArray(x.items)||x.items.length>5)return;
 const items:PriorityItem[]=[];for(const i of x.items){if(!i||typeof i.title!=='string'||!taskTitle(i.title.trim(),true)||!(i.due===null||validDay(i.due))||!['personal',...AGENT_SCOPES].includes(i.scope))return;items.push({title:i.title.trim(),due:i.due,scope:i.scope});}
 if((x.mode==='confirm')!==!!items.length)return;const flow=flowOf(items);if(new TextEncoder().encode(JSON.stringify(flow)).length>850)return;return flow;
}
export function normalizePriorityReceipt(v:unknown):string[]|undefined{
 if(!Array.isArray(v)||!v.length||v.length>5||v.some(s=>typeof s!=='string'||!s.trim()||s.length>250))return;
 const titles=v.map(s=>s.trim());return new TextEncoder().encode(JSON.stringify(titles)).length<=850?titles:undefined;
}
const intentionPrefix=/^(?:my (?:top |main |daily |new )?priorities (?:are|include|will be)|my (?:first |top |main |next )?priority is|i (?:need|want|have) to|i(?:'ve got| gotta| got) to|i should|we (?:need|have) to|first (?:i need to|i want to)|another priority is|the next priority is)\s*[:,-]?\s*/i;
const additionPrefix=/^(?:(?:also|and|then|add(?: another)?|another priority is|one more(?: priority is)?|next priority is)\s+)+/i;
function parseItems(raw:string,day:string,explicit=false):PriorityItem[]{
 let s=clean(raw);const named=intentionPrefix.test(s);s=s.replace(intentionPrefix,'').replace(additionPrefix,'').trim();
 const split=new RegExp('(?:[;\\n]+|,\\s*(?=(?:and\\s+)?(?:\\d+[.)]|(?:first|second|third|next|finally)\\b|(?:i need to |i want to )?'+action+'\\b))|\\s+and\\s+(?=(?:i need to |i want to )?'+action+'\\b))','i');
 const pieces=s.split(split);
 if(pieces.length>5)throw Error('Let’s handle up to five priorities at a time. Tell me the first five.');
 return pieces.map(piece=>{
  let p=piece.trim().replace(/^[-•\d.)\s]+/,'').replace(/^(?:and\s+)?(?:(?:first|second|third|next|finally)(?:ly)?[, :]*)?(?:i (?:need|want|have) to\s+)?/i,'').replace(additionPrefix,'').replace(intentionPrefix,'').replace(/^(?:call it|name it|called|named)\s+/i,'').trim();
  let due:string|null=null;
  const d=p.match(new RegExp('\\s+(?:(?:due|by|on|for)\\s+)?('+date+')$','i'));
  if(d){const parsed=parseCommand('Add task: fixture by '+d[1],day);if(parsed.kind==='add')due=parsed.due;p=p.slice(0,d.index).trim();}
  if(!taskTitle(p,explicit||named))throw Error('I’m not sure that was a task. I haven’t changed your priorities. Tell me a specific action, such as “Pick up the kids,” or explicitly say “Add a priority called …”.');
  return {title:p[0].toUpperCase()+p.slice(1),due,scope:'personal'};
 });
}
export type PriorityDecision={reply:string;context:ConversationContext}|{save:PriorityItem[]};
const start=/^(?:(?:i (?:want|need) (?:you )?to |let's |help me )?(?:update|change|set|revise|organize|plan|manage|add to|work on|adjust|edit) (?:my |the |today's |our )?(?:(?:daily |top )?priorities|(?:daily |today's )?plan|(?:to-do |todo |task )?list)(?:\b[\s,:-].*)?|(?:ask|prompt) me (?:about|for|what) (?:my |the )?priorities.*)$/i;
const direct=/^(?:add|create|set|put|make)\s+(?:(?:a|an|my|our|another|one more)\s+)?(?:(?:new|high[- ]priority|top)\s+)?priorit(?:y|ies)(?:\s+(?:to|on|in|for)\s+(?:(?:my|our|the|today's)\s+)?(?:dashboard|daily plan|plan|list|priority list))?(?:\s*[,;:-]\s*|\s+)(?:(?:called|call it|named|name it|which is|that is)\s+)?(.+)$/i;
const options=/^(?:what (?:options?|command|phrase)(?:\b.*)?|what (?:do|should|can) i (?:need to )?say.*|how (?:do|can) i (?:use|talk to|tell) (?:you|chief).*)$/i;
const locate=/^(?:(?:where|were) (?:are |were |is |was |did )?(?:those|these|them|they|it|that|my priorities)(?:\s+(?:at|go|saved|put|located|on the dashboard))?|where(?:'s| is) (?:my|the) (?:priority list|daily plan|plan)|(?:show|list|read back|repeat) (?:me )?(?:my |the |those |these )?(?:priorities|priority list|draft|saved priorities)|what (?:did you|have you) (?:add|save)|what are (?:my |the )?(?:priorities|tasks))$/i;
function format(items:PriorityItem[],brief:Brief){
 return items.map((i,n)=>{const existing=brief.tasks.find(t=>!t.completed&&key(t.title)===key(i.title));return (n+1)+'. '+i.title+(i.due?' — due '+i.due:existing?.due_date?' — keep due '+existing.due_date:' — no deadline set')+(existing?' (existing task)':'');}).join('\n');
}
const draftReply=(flow:PriorityFlow,brief:Brief,prefix='Got it. Here’s what I’ll mark high priority:'):PriorityDecision=>({reply:prefix+'\n'+format(flow.items,brief)+'\nNothing is saved yet. Ready to save, add another priority, or change something?',context:{priorityFlow:flow}});
const keep=(flow:PriorityFlow,reply:string):PriorityDecision=>({reply,context:{priorityFlow:flow}});
function appendItems(input:string,flow:PriorityFlow|undefined,brief:Brief,explicit=false,replace=false):PriorityDecision{
 const current=flow??flowOf();
 try{
  const list=replace?[]:[...current.items];
  for(const draft of parseItems(input,brief.day,explicit)){
   // Use the precise existing task title when the only differences are punctuation/articles.
   const existing=brief.tasks.filter(t=>!t.completed&&key(t.title)===key(draft.title));
   const item=existing.length===1?{...draft,title:existing[0].title,scope:existing[0].scope??'personal'}:draft;
   const idx=list.findIndex(x=>key(x.title)===key(item.title));
   if(idx<0)list.push(item);else if(item.due)list[idx]={...list[idx],due:item.due};
  }
  const result=flowOf(list);
  if(list.length>5||!normalizePriorityFlow(result))return keep(current,'Your draft is full or too long. Save the current list first, or shorten a task.');
  return draftReply(result,brief);
 }catch(e){return keep(current,e instanceof Error?e.message:'Tell me one task at a time. Your draft is unchanged.');}
}
function targetIndex(s:string,items:PriorityItem[]){
 const t=s.toLowerCase().trim().replace(/^(?:the|my)\s+/,'').replace(/\s+(?:one|priority|task|item)$/,'');
 const n=['first','second','third','fourth','fifth'].indexOf(t);
 if(n>=0)return n<items.length?n:-1;
 if(/^(?:#|number )?[1-5]$/.test(t)){const i=Number(t.replace(/^(?:#|number )/,''))-1;return i<items.length?i:-1;}
 const matches=items.map((x,i)=>key(x.title)===key(s)?i:-1).filter(i=>i>=0);return matches.length===1?matches[0]:-1;
}
export function priorityConversation(raw:string,context:ConversationContext,brief:Brief):PriorityDecision|null{
 const s=clean(raw),flow=normalizePriorityFlow(context.priorityFlow);
 if(options.test(s))return {reply:'You can just talk to me. Say “Add a priority to my dashboard called pick up the kids,” or “Update my priorities.” I’ll read back the draft and wait for you to confirm. You can also ask what’s due or what’s on your calendar.',context:flow?{priorityFlow:flow}:context};
 if(locate.test(s)){
  if(flow?.items.length)return draftReply(flow,brief,'These are still in your draft, not on the dashboard:');
  const receipt=normalizePriorityReceipt(context.priorityReceipt),saved=brief.tasks.filter(t=>!t.completed&&t.priority==='high'&&(!receipt||receipt.some(x=>key(x)===key(t.title))));
  if(saved.length)return {reply:'They’re saved under Daily Plan → Tasks, marked high priority. '+saved.slice(0,5).map(t=>t.title).join('; ')+'. You can tap Open daily plan below.',context:flow?{priorityFlow:flow}:context};
  return {reply:'Open Daily Plan → Tasks to see saved priorities. I don’t see '+(receipt?'those saved tasks':'any saved high-priority tasks')+' right now.'+(flow?' Tell me what you want to add.':''),context:flow?{priorityFlow:flow}:context};
 }
 if(/^(?:cancel|never mind|nevermind|stop updating|discard)(?: (?:it|this|the draft|priorities|the list))?$/i.test(s)&&flow)return {reply:'No problem. I discarded the draft; your saved plan is unchanged.',context:{}};
 if(flow&&/^(?:start over|reset|try again|clear (?:the |my )?draft|replace (?:them|the list))$/i.test(s))return keep(flowOf(),prompt);
 if(flow&&isPriorityConfirmation(s))return flow.mode==='confirm'?{save:flow.items}:keep(flow,'I’m ready. What task should I add first?');
 if(ACK.test(s)){if(flow)return keep(flow,flow.items.length?'You’re welcome. Your draft is unchanged. Say “go ahead and save those” whenever you’re ready.':'You’re welcome! What’s the first task you want to prioritize?');return {reply:'You’re welcome. What else can I help with?',context};}
 if(flow&&/^(?:no|not yet|nope|not now|wait|hold on|don't save(?: them| it| those)?|don't add(?: them| those)?)$/i.test(s))return keep(flow,'No problem. I’ll keep the draft as it is. Tell me what to change, or say cancel.');
 if(flow){
  const remove=s.match(/^(?:remove|delete|drop|take off)\s+(.+)$/i);
  const edit=s.match(/^(?:change|replace|rename|correct)\s+(.+?)\s+(?:to|with|as)\s+(.+)$/i);
  const replace=s.match(/^(?:replace (?:my |the )?(?:list|draft|priorities) with|start over with)\s+(.+)$/i);
  if(replace)return appendItems(replace[1],flow,brief,true,true);
  if(remove||edit){
   const idx=targetIndex((remove??edit)![1],flow.items);
   if(idx<0)return keep(flow,'Which draft priority do you mean? Say its number or exact title. Your draft is unchanged.');
   try{
    const items=[...flow.items];
    if(remove)items.splice(idx,1);
    else{const next=parseItems(edit![2],brief.day,true);if(next.length!==1)throw Error('Please give me one replacement task.');items[idx]={...next[0],scope:items[idx].scope,due:next[0].due??items[idx].due};}
    const result=flowOf(items);if(!normalizePriorityFlow(result))throw Error('That change would make the draft too long.');
    return items.length?draftReply(result,brief,'Updated your draft:'):keep(result,'Removed that draft task. What would you like to prioritize instead?');
   }catch(e){return keep(flow,e instanceof Error?e.message:'I couldn’t interpret that change.');}
  }
 }
 if(/^(?:add|create|make|set|put) (?:a |an |another )?(?:new |high |top )?priorit(?:y|ies)(?: (?:to|on|in|for) (?:my |our |the )?(?:dashboard|daily plan|plan|list))?$/i.test(s))return flow?.items.length?draftReply(flow,brief):keep(flowOf(),prompt);
 const explicit= s.match(/^(?:update|set|revise|change) (?:my |our |the )?(?:priorities|daily plan|plan) (?:to|with|include) (.+)$/i)??s.match(direct)??s.match(/^(?:add|put|make)\s+(.+?)\s+(?:to|on|as)\s+(?:my |our |the |a )?(?:(?:new |high |top )?priorit(?:y|ies)|(?:daily )?priority list)$/i);
 if(explicit)return appendItems(explicit[1],flow,brief,true);
 if(start.test(s)||/^(?:add|create|make) (?:a |an |another )?(?:new |high |top )?priorit(?:y|ies)(?: (?:to|on) (?:my |our |the )?(?:dashboard|plan|list))?$/i.test(s)){
  return flow?.items.length?draftReply(flow,brief,'Here’s your current draft. Tell me another task, or change a specific item:'):keep(flowOf(),prompt);
 }
 if(!flow&&intentionPrefix.test(s)&&/^my .*priorit/i.test(s))return appendItems(s,undefined,brief,true);
 if(!flow)return null;
 if(question.test(s)||unclear.test(s)||/^(?:what a|how about|good morning|good night|see you)\b/i.test(s))return keep(flow,'I’m keeping your priority draft unchanged. '+(flow.items.length?'Tell me another task, change an item, or say “go ahead and save those”.':'Tell me a task you’d like to prioritize.'));
 return appendItems(s,flow,brief,additionPrefix.test(s)||intentionPrefix.test(s));
}
