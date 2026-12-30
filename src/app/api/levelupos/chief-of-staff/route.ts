import {chiefBusiness} from '@/lib/levelupos/business-server';
import {businessIntent} from '@/lib/levelupos/business';
import {priorityConversation,isPriorityConfirmation} from '@/lib/levelupos/chief-priorities';
import {chiefCalendar} from '@/lib/levelupos/calendar-server';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth/getAuthenticatedUser';
import { resolveAccessTierForUser } from '@/lib/access/getUserAccess';
import { readChief, taskFields } from '@/lib/levelupos/chief-server';
import { conversationalCommand,memoryIntent,memoryReply,normalizeContext,riskyCredential,type MemorySnapshot } from '@/lib/levelupos/chief-memory';
import { readMemory,saveTurn,saveNote,changeMemory } from '@/lib/levelupos/chief-memory-server';
import { matchTask, parseCommand, replyFor, scopeLabel, type Command, type Task, type ConversationContext } from '@/lib/levelupos/chief';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export const maxDuration=30;
const json=(v:unknown,status=200)=>NextResponse.json(v,{status,headers:{'Cache-Control':'private, no-store'}});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function authorize(request:NextRequest){
 const auth=await getAuthenticatedUser(request);
 if(!auth)return {auth:null,error:json({error:'Sign in required.'},401)};
 if(await resolveAccessTierForUser(auth.user,auth.supabase)!=='full')return {auth:null,error:json({error:'Full access required.'},403)};
 return {auth,error:null};
}
export async function GET(request:NextRequest){
 try{const {auth,error}=await authorize(request);if(!auth)return error;
 return json(request.nextUrl.searchParams.get('memory')==='1'?await readMemory(auth.supabase,auth.user.id):await readChief(auth.supabase,auth.user.id));}catch{return json({error:'Chief of Staff unavailable. Refresh to retry.'},503);}
}
async function body(request:NextRequest){
 if(!request.body)throw new Error('Missing request.');
 const reader=request.body.getReader(),decoder=new TextDecoder();let size=0,text='';
 try{for(;;){const b=await reader.read();if(b.done)break;size+=b.value.length;if(size>32000){await reader.cancel();throw new Error('Request is too large.');}text+=decoder.decode(b.value,{stream:true});}text+=decoder.decode();}
 finally{reader.releaseLock();}
 return JSON.parse(text) as {message?:unknown;requestId?:unknown;review?:unknown;restore?:unknown;conversation?:unknown;context?:unknown;memoryAction?:unknown;enabled?:unknown;noteId?:unknown};
}
export async function POST(request:NextRequest){
 try {
  const origin=request.headers.get('origin');if(origin&&origin!==request.nextUrl.origin)return json({error:'Cross-origin requests not allowed.'},403);
  if(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')return json({error:'Expected JSON.'},415);
  const {auth,error}=await authorize(request);if(!auth)return error;
  const db=auth.supabase,userId=auth.user.id;
  let input:Awaited<ReturnType<typeof body>>;
  try{input=await body(request);}catch{return json({error:'Invalid or oversized request.'},400);}
  if(!input||typeof input.requestId!=='string'||!uuid.test(input.requestId))return json({error:'Valid request ID required.'},400);
  if(input.memoryAction!==undefined){try{return json(await changeMemory(db,userId,input.memoryAction,input.enabled,input.noteId));}catch{return json({error:'Memory controls unavailable. No further action taken.'},400);}}
  const conversation=input.conversation===true&&typeof input.message==='string';
  const raw=conversation?(input.message as string).trim():'';
  if(conversation&&(!raw||raw.length>1500))return json({error:'Enter a message of up to 1,500 characters.'},400);
  if(conversation&&riskyCredential(raw))return json({reply:'I won’t save or process passwords, account numbers, API keys, or similar credentials. Please describe the task without them.',context:{},brief:null,memorySaved:false});
  const memory:MemorySnapshot=conversation?await readMemory(db,userId):{available:false,enabled:false,turns:[],notes:[]};
  const previous=memory.available&&memory.enabled?memory.turns.find(t=>t.id===input.requestId):undefined;
  if(previous){if(previous.message!==raw)return json({error:'Request ID already used.'},409);return json({reply:previous.reply,brief:null,context:previous.context,memoryEnabled:true,memorySaved:true});}
  const currentContext:ConversationContext=input.context!==undefined?normalizeContext(input.context):memory.enabled?normalizeContext(memory.turns[0]?.context):{};
  const finish=async(reply:string,brief:Awaited<ReturnType<typeof readChief>>|null,context:ConversationContext={},keep=true)=>{
   let saved=false;
   if(conversation&&keep&&memory.enabled)saved=await saveTurn(db,userId,input.requestId as string,raw,reply,context).catch(()=>false);
   return json({reply,brief,context,...(conversation?{memoryEnabled:memory.enabled,memoryAvailable:memory.available,memorySaved:saved,memoryWarning:keep&&memory.enabled&&!saved?'The action may have succeeded, but this exchange could not be saved to memory.':!memory.available?'Saved memory is unavailable right now.':undefined}:{})});
  };
  if(conversation&&(currentContext.businessDraft||businessIntent(raw))){
   if(currentContext.priorityFlow)return finish('Finish or discard your priority draft before updating Business. Nothing changed.',null,currentContext);
   const b=await chiefBusiness(db,userId,raw,input.requestId as string,currentContext.businessDraft);
   if(b){let next=null; if(b.changed)try{next=await readChief(db,userId);}catch{}return finish(b.reply,next,b.draft?{businessDraft:b.draft}:{agent:'sales'});}
  }
  if(conversation){const intent=currentContext.priorityFlow&&(isPriorityConfirmation(raw)||/^(?:clear (?:the |my )?draft|delete (?!.*\b(?:memory|history|conversation|note)\b).+)[.!?]*$/i.test(raw))?null:memoryIntent(raw);if(intent){const reply=intent.kind==='remember'?await saveNote(db,userId,input.requestId as string,intent.note,memory):memoryReply(intent,memory);return finish(reply,null,currentContext,false);}}
  if(conversation){const calendarReply=await chiefCalendar(db,userId,raw,input.requestId as string);if(calendarReply!==null)return finish(calendarReply,null,currentContext,false);}
  const brief=await readChief(db,userId);
  if(conversation){
   const guided=priorityConversation(raw,currentContext,brief);
   if(guided){
    if('reply' in guided)return finish(guided.reply,brief,guided.context);
    if(!brief.storageReady)return finish('Your planning storage is unavailable. Nothing was changed. Try again later.',brief,currentContext);
    const result=await db.rpc('levelupos_chief_save_priorities',{p_request:input.requestId,p_items:guided.save});
    if(result.error)return finish('I couldn’t save your priority list. Nothing was changed. Say “save them” to retry.',brief,currentContext);
    let next=null;try{next=await readChief(db,userId);}catch{}
    return finish('Done. I marked '+guided.save.length+' priorit'+(guided.save.length===1?'y':'ies')+' high and updated your daily plan: '+guided.save.map(i=>i.title).join('; ')+'. They’re under Daily Plan → Tasks. Anything else you want to add or change?',next,{priorityReceipt:guided.save.map(i=>i.title)});
   }
  }
  let command:Command;
  try{
   if(typeof input.review==='string'&&input.review.length<=250)command={kind:'review',id:input.review};
   else if(typeof input.restore==='string'&&input.restore.length<=250)command={kind:'restore',id:input.restore};
   else if(conversation){const interpreted=conversationalCommand(raw,currentContext,brief);if('reply' in interpreted)return finish(interpreted.reply,brief,interpreted.context??currentContext);command=interpreted.command;}
   else if(typeof input.message==='string')command=parseCommand(input.message,brief.day);
   else return json({error:'Enter a message.'},400);
  }catch(e){return json({error:e instanceof Error?e.message:'Unsupported command.'},400);}
  if(['brief','deadlines','status','agent','help'].includes(command.kind))return finish(replyFor(command,brief),brief,command.kind==='agent'?{agent:command.scope}: {});
  if(!brief.storageReady)return json({error:'Planning storage unavailable or incomplete. No changes made.'},503);
  let reply='';let context:ConversationContext={};
  switch(command.kind){
   case 'add':{
    const fields={user_id:userId,id:input.requestId,title:command.title,scope:command.scope,due_date:command.due,priority:command.priority};
    const result=await db.from('levelupos_chief_tasks').insert(fields);
    if(result.error){
     const prior=await db.from('levelupos_chief_tasks').select(taskFields).eq('user_id',userId).eq('id',input.requestId).maybeSingle();
     if(result.error.code!=='23505'||!prior.data||prior.data.title!==fields.title||prior.data.scope!==fields.scope||prior.data.due_date!==fields.due_date||prior.data.priority!==fields.priority)return json({error:'Task could not be saved. Refresh and retry.'},409);
    }
    context={taskId:input.requestId,awaitingDeadline:!command.due};
    reply='Saved '+command.title+(command.due?' · due '+command.due:'')+(command.priority==='high'?' · high priority':'')+'.'+(!command.due?' When should it be due? Say a day, or say no deadline.':'');break;
   }
   case 'complete':case 'reopen':case 'prioritize':case 'move':{
    let task:Task;try{task=matchTask(brief.tasks,command.target);}catch(e){return json({error:e instanceof Error?e.message:'Task not found.'},400);}
    const patch=command.kind==='complete'?{completed:true}:command.kind==='reopen'?{completed:false}:command.kind==='prioritize'?{priority:'high'}:{due_date:'due' in command?command.due:null,...(command.kind==='move'&&command.priority==='high'?{priority:'high'}:{})};
    const result=await db.from('levelupos_chief_tasks').update({...patch,version:task.version+1}).eq('user_id',userId).eq('id',task.id).eq('version',task.version).select('id').maybeSingle();
    if(result.error||!result.data)return json({error:'Task changed or could not be saved. Refresh and retry.'},409);
    context={taskId:task.id};
    reply=(command.kind==='complete'?'Completed':command.kind==='reopen'?'Reopened':command.kind==='prioritize'?'Prioritized':'Rescheduled')+': '+task.title+(command.kind==='move'?' to '+command.due+(command.priority==='high'?' and marked high priority':''):'')+'.';break;
   }
   case 'focus':{
    // Update existing row without granting writes to owner/day. A concurrent insert is retried as an update.
    const updated=await db.from('levelupos_chief_focus').update({scope:command.scope}).eq('user_id',userId).eq('day',brief.day).select('day').maybeSingle();
    if(updated.error)return json({error:'Focus could not be saved.'},503);
    if(!updated.data){
     const inserted=await db.from('levelupos_chief_focus').insert({user_id:userId,day:brief.day,scope:command.scope});
     if(inserted.error&&inserted.error.code!=='23505')return json({error:'Focus could not be saved.'},503);
     if(inserted.error){const retry=await db.from('levelupos_chief_focus').update({scope:command.scope}).eq('user_id',userId).eq('day',brief.day).select('day').maybeSingle();if(retry.error||!retry.data)return json({error:'Focus changed; retry.'},409);}
    }
    if(command.scope)context={agent:command.scope};
    reply=command.scope?'Today’s focus is '+scopeLabel(command.scope)+'. Urgent deadlines still take precedence.':'Daily focus cleared.';break;
   }
   case 'review':case 'restore':{
    if(command.kind==='review'){
     const item=[...brief.priorities,...brief.deadlines].find(x=>x.id===command.id&&!x.task);
     if(!item&&!brief.reviewed.some(x=>x.id===command.id))return json({error:'Recommendation no longer available.'},409);
     if(item){const r=await db.from('levelupos_chief_reviews').insert({user_id:userId,day:brief.day,signal_id:item.id,title:item.title.slice(0,300)});if(r.error&&r.error.code!=='23505')return json({error:'Review could not be saved.'},503);}
     reply='Marked reviewed for today. Deadlines remain visible and the source record is unchanged.';
    }else{const r=await db.from('levelupos_chief_reviews').delete().eq('user_id',userId).eq('day',brief.day).eq('signal_id',command.id);if(r.error)return json({error:'Unable to restore recommendation.'},503);reply='Restored recommendation.';}break;
   }
   case 'context':{
    const note=command.note.trim();if(!note||note.length>1500)return json({error:'Enter a context note of up to 1,500 characters.'},400);
    const current=await db.from('levelupos_agent_context').select('notes,enabled,updated_at').eq('user_id',userId).eq('scope',command.scope).maybeSingle();
    if(current.error)return json({error:'Agent context unavailable.'},503);
    const prior=current.data?.notes??'',already=prior===note||prior.split('\n\n').includes(note)||prior.endsWith('\n\n'+note),notes=already?prior:prior?prior+'\n\n'+note:note;
    if(notes.length>4000)return json({error:'Context would exceed 4,000 characters. Edit Agent Context first.'},400);
    if(!already){const values={notes,origin:'user',updated_at:new Date().toISOString()};const r=current.data?await db.from('levelupos_agent_context').update(values).eq('user_id',userId).eq('scope',command.scope).eq('updated_at',current.data.updated_at).select('scope').maybeSingle():await db.from('levelupos_agent_context').insert({user_id:userId,scope:command.scope,enabled:true,...values}).select('scope').maybeSingle();if(r.error||!r.data)return json({error:'Context changed; refresh and retry.'},409);}
    context={agent:command.scope};
    reply='Saved your instruction in '+scopeLabel(command.scope)+' Agent Context.'+(current.data?.enabled===false?' Context is disabled; enable it before the next run.':' The next scheduled run can use it.');break;
   }
   case 'ask':{
    const question=command.question.trim();if(!question||question.length>1500)return json({error:'Enter a question of up to 1,500 characters.'},400);
    const existing=await db.from('levelupos_agent_questions').select('scope,question').eq('user_id',userId).eq('chief_request_id',input.requestId).maybeSingle();
    if(existing.error)return json({error:'Question inbox unavailable.'},503);
    if(existing.data&&(existing.data.scope!==command.scope||existing.data.question!==question))return json({error:'Request ID already used.'},409);
    if(!existing.data){
     if(brief.pending===null||brief.pending>=20)return json({error:'Question inbox unavailable or at its 20-pending limit.'},409);
     const r=await db.from('levelupos_agent_questions').insert({user_id:userId,scope:command.scope,question,chief_request_id:input.requestId});
     if(r.error){
      const retry=await db.from('levelupos_agent_questions').select('scope,question').eq('user_id',userId).eq('chief_request_id',input.requestId).maybeSingle();
      if(r.error.code!=='23505'||!retry.data||retry.data.scope!==command.scope||retry.data.question!==question)return json({error:'Question could not be queued.'},503);
     }
    }
    context={agent:command.scope};
    reply='Queued for '+scopeLabel(command.scope)+' to research during the next scheduled sweep. The answer will appear in your inbox; it has not run yet.';break;
   }
   default:return json({error:'Unsupported command.'},400);
  }
  let next=null;try{next=await readChief(db,userId);}catch{/* mutation committed; read can retry */}
  return finish(reply,next,context);
 }catch{return json({error:'Request unavailable. Refresh to check saved changes before retrying.'},503);}
}
