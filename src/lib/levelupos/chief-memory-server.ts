import type {SupabaseClient} from '@supabase/supabase-js';
import {historyLimit,noteLimit,normalizeContext,riskyCredential,type MemoryRow,type MemorySnapshot} from './chief-memory';
import type {ConversationContext} from './chief';
const table='levelupos_chief_memory',settings='levelupos_chief_memory_settings',fields='id,kind,message,reply,context,created_at';
export async function readMemory(db:SupabaseClient,userId:string):Promise<MemorySnapshot>{
 const [flag,turns,notes]=await Promise.all([
  db.from(settings).select('enabled').eq('user_id',userId).maybeSingle(),
  db.from(table).select(fields).eq('user_id',userId).eq('kind','turn').order('created_at',{ascending:false}).order('id',{ascending:false}).limit(historyLimit),
  db.from(table).select(fields).eq('user_id',userId).eq('kind','note').order('created_at',{ascending:false}).order('id',{ascending:false}).limit(noteLimit)
 ]);
 if(flag.error||turns.error||notes.error)return {available:false,enabled:false,turns:[],notes:[]};
 const map=(data:unknown):MemoryRow[]=>Array.isArray(data)?data.map(row=>({...row,context:normalizeContext(row.context)})) :[];
 return {available:true,enabled:flag.data?.enabled!==false,turns:map(turns.data),notes:map(notes.data)};
}
export async function saveTurn(db:SupabaseClient,userId:string,id:string,message:string,reply:string,context:ConversationContext){
 if(riskyCredential(message)||riskyCredential(reply))return false;
 const result=await db.from(table).insert({user_id:userId,id,kind:'turn',message:message.slice(0,1500),reply:reply.slice(0,8000),context:normalizeContext(context)});
 return !result.error;
}
export async function saveNote(db:SupabaseClient,userId:string,id:string,note:string,memory:MemorySnapshot):Promise<string>{
 if(!memory.available||!memory.enabled)return 'Memory is unavailable or paused. Open Memory to enable it before saving a note.';
 if(!note||note.length>1000)return 'Please keep each memory note under 1,000 characters.';
 if(riskyCredential(note))return 'I won’t save passwords, account numbers, keys, or similar credentials. Keep those out of Chief.';
 if(memory.notes.some(n=>n.message.toLowerCase()===note.toLowerCase()))return 'I already have that saved as a memory note.';
 if(memory.notes.length>=noteLimit)return 'You have 50 saved notes. Remove an older note in Memory to make room.';
 const r=await db.from(table).insert({user_id:userId,id,kind:'note',message:note,reply:null,context:{}});
 return r.error?'I couldn’t save that note. Open Memory to check the saved list before trying again.':'I’ll remember that: '+note+'. You can review or remove it in Memory.';
}
export async function changeMemory(db:SupabaseClient,userId:string,action:unknown,enabled:unknown,id:unknown):Promise<MemorySnapshot>{
 if(action==='toggle'&&typeof enabled==='boolean'){
  const r=await db.from(settings).update({enabled}).eq('user_id',userId).select('enabled').maybeSingle();
  if(r.error)throw new Error('Could not change memory setting');
  if(!r.data){const ins=await db.from(settings).insert({user_id:userId,enabled});if(ins.error){if(ins.error.code!=='23505')throw new Error('Could not change memory setting');const retry=await db.from(settings).update({enabled}).eq('user_id',userId);if(retry.error)throw new Error('Could not change memory setting');}}
 }else if(action==='clear_history'||action==='clear_all'||action==='forget_note'){
  let q=db.from(table).delete().eq('user_id',userId);
  if(action==='clear_history')q=q.eq('kind','turn');
  if(action==='forget_note'){if(typeof id!=='string'||!/^[0-9a-f-]{36}$/i.test(id))throw new Error('Invalid note');q=q.eq('kind','note').eq('id',id);}
  const r=await q;if(r.error)throw new Error('Could not clear memory');
 }else throw new Error('Unknown memory control');
 return readMemory(db,userId);
}
