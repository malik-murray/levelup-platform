import type {SupabaseClient} from '@supabase/supabase-js';
import {easternDay,type Signal} from './chief';
import {businessHelp,businessIntent,confirmation,interpretBusiness,parseMutation,describeRecord,parseFields,uuid,type BusinessData,type BusinessDraft,type Mutation,type RecordRow,type Fields} from './business';
import {changesFor,type Prospect} from './sales';
const TABLE='levelupos_business_records';
export async function readBusiness(db:SupabaseClient,userId:string,now=new Date()):Promise<BusinessData>{
 const [r,s]=await Promise.all([
  db.from(TABLE).select('*',{count:'exact'}).eq('user_id',userId).order('updated_at',{ascending:false}).order('id').limit(1000),
  db.from('levelupos_sales_prospects').select('*',{count:'exact'}).eq('user_id',userId).order('updated_at',{ascending:false}).order('id').limit(1000)
 ]);if(r.error||s.error)throw new Error('Business records are unavailable.');
 return {rows:(r.data??[]) as RecordRow[],leads:(s.data??[]) as Prospect[],complete:r.count===(r.data??[]).length&&s.count===(s.data??[]).length,day:easternDay(now)};
}
export async function businessSignals(db:SupabaseClient,userId:string,day:string):Promise<Signal[]>{
 const r=await db.from(TABLE).select('id,kind,title,status,due_date,period_end,updated_at').eq('user_id',userId).order('due_date',{ascending:true,nullsFirst:false}).limit(500);if(r.error)return [];
 return (r.data??[]).filter(x=>x.kind==='client'?x.status==='active'&&x.due_date:['project','milestone'].includes(x.kind)?!['complete','archived'].includes(x.status)&&x.due_date||x.status==='blocked':x.kind==='goal'&&x.status==='active'&&x.period_end>=day&&x.period_end<=day.slice(0,7)+'-31').map(x=>({id:'business:'+x.id,scope:'sales',title:(x.kind==='client'?'Client renewal: ':x.status==='blocked'?'Unblock: ':x.kind==='goal'?'Review goal: ':'Deliver: ')+x.title,reason:'Business Command Center · '+x.status,action:'Open Business → '+(x.kind==='client'?'Clients':x.kind==='goal'?'Goals':'Projects')+' to update progress.',deadline:x.kind==='goal'?x.period_end:x.due_date,weight:x.status==='blocked'?95:88,asOf:x.updated_at?.slice(0,10)??day}));
}
const same=(a:Fields,b:Fields)=>JSON.stringify(parseFields(a))===JSON.stringify(parseFields(b));
export async function saveBusiness(db:SupabaseClient,userId:string,raw:Mutation,requestId:string):Promise<RecordRow>{
 const m=parseMutation(raw),f=m.fields;if(!uuid.test(requestId))throw new Error('Invalid request ID.');
 if(f.kind==='transaction'&&f.event_date&&f.event_date>easternDay())throw new Error('Record cash only after it was actually received or paid.');
 if(f.parent_id){const p=await db.from(TABLE).select('kind').eq('user_id',userId).eq('id',f.parent_id).maybeSingle();if(p.error||p.data?.kind!==(f.kind==='project'?'client':'project'))throw new Error('Linked record is not available or has the wrong type.');}
 const id=m.id??requestId,existing=await db.from(TABLE).select('*').eq('user_id',userId).eq('id',id).maybeSingle();if(existing.error)throw new Error('Business records unavailable.');
 const row=existing.data as RecordRow|null;
 if(row?.last_request===requestId&&same(row,f))return row;
 if(m.id&&(!row||row.version!==m.version||row.kind!==f.kind))throw new Error('Record changed or no longer exists. Refresh and try again.');
 if(!m.id&&row)throw new Error('Request ID has already been used.');
 const now=new Date().toISOString();const {kind,...rest}=f;
 const result=m.id?await db.from(TABLE).update({...rest,version:m.version+1,last_request:requestId,updated_at:now}).eq('user_id',userId).eq('id',id).eq('version',m.version).select('*').maybeSingle():await db.from(TABLE).insert({...f,id,user_id:userId,version:0,last_request:requestId,created_at:now,updated_at:now}).select('*').maybeSingle();
 if(result.error||!result.data)throw new Error('Change could not be saved; refresh before retrying.');
 return result.data as RecordRow;
}
export type BusinessReply={reply:string;draft?:BusinessDraft;changed?:boolean};
export async function chiefBusiness(db:SupabaseClient,userId:string,raw:string,requestId:string,draft?:BusinessDraft):Promise<BusinessReply|null>{
 const s=raw.trim().replace(/[.!?]+$/,'').trim();
 if(draft){
  if(/^(?:cancel|discard(?: (?:the |this )?draft)?|start over|never mind|discard business update)$/i.test(s))return {reply:'Discarded the business draft. No changes were saved.'};
  if(confirmation(s)){
   try{
    const c=draft.change;
    if(c.type==='record'){const saved=await saveBusiness(db,userId,c.mutation,requestId);return {reply:'Saved '+saved.kind+' '+saved.title+' in Business Command Center. What else should we update?',changed:true};}
    const r=await db.from('levelupos_sales_prospects').select('*').eq('user_id',userId).eq('id',c.id).maybeSingle();if(r.error||!r.data||r.data.version!==c.version)throw new Error('Prospect changed. Open Sales or restate your update.');const patch=changesFor(r.data as Prospect,c.action,new Date().toISOString());const u=await db.from('levelupos_sales_prospects').update(patch).eq('user_id',userId).eq('id',c.id).eq('version',c.version).select('id').maybeSingle();if(u.error||!u.data)throw new Error('Prospect changed; refresh and retry.');return {reply:'Saved the confirmed update in Sales Command Center. No external message was sent.',changed:true};
   }catch(e){return {reply:(e instanceof Error?e.message:'Unable to save.')+' Nothing else changed. Restate the update to prepare a new draft.'};}
  }
  if(/^(?:thank(?:s| you)(?: so much)?|no|not yet|okay|ok|got it|what|where|what did you say|what are you saving)$/i.test(s))return {reply:'The draft is still unsaved: '+draft.text+'. Say “save it” or “discard draft”.',draft};
  // Never replace a pending write with unrelated background conversation.
  return {reply:'We have an unsaved business update. Say “save it” to confirm or “discard draft” before starting another change.',draft};
 }
 if(!businessIntent(raw))return null;
 try{const data=await readBusiness(db,userId);return interpretBusiness(raw,data);}catch(e){return {reply:(e instanceof Error?e.message:'Business is unavailable.')+' No changes made. '+businessHelp};}
}
