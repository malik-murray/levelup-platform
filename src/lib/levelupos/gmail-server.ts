import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { changesFor, type Prospect } from './sales';
import { gmailScopes, seal, unseal, proof, rawMail, singleAddress, replyCandidate, header, plainText, sender, type GmailMessage } from './gmail-domain';
export const COOKIE='levelupos_gmail_state';
export const CALLBACK_PATHS=['/api/levelupos/gmail/callback','/api/integrations/google/callback'] as const;
export function validCallback(redirect:string){
 try{const u=new URL(redirect);return CALLBACK_PATHS.some(path=>path===u.pathname)&&!u.search&&!u.hash&&!u.username&&!u.password&&(u.protocol==='https:'||(u.protocol==='http:'&&u.hostname==='localhost'));}catch{return false;}
}
export const CONNECTION='levelupos_gmail_connections', DELIVERIES='levelupos_gmail_deliveries';
export type Config={owner:string;email:string;clientId:string;secret:string;redirect:string;key:Buffer};
export function config():Config|null{
 const {LEVELUPOS_GMAIL_OWNER_ID:owner,LEVELUPOS_GMAIL_EMAIL:email,LEVELUPOS_GMAIL_CLIENT_ID:clientId,LEVELUPOS_GMAIL_CLIENT_SECRET:secret,LEVELUPOS_GMAIL_REDIRECT_URI:redirect,LEVELUPOS_GMAIL_ENCRYPTION_KEY:key}=process.env;
 if(!owner||!email||!clientId||!secret||!redirect||!key||!singleAddress(email))return null;
 const bytes=Buffer.from(key,'base64');if(bytes.length!==32)return null;
 if(!validCallback(redirect))return null;
 return {owner,email:email.toLowerCase(),clientId,secret,redirect,key:bytes};
}
export class GmailError extends Error{constructor(message:string,public status=400){super(message);}}
export function startOauth(c:Config,user:string){
 const state=randomBytes(32).toString('base64url'),verifier=randomBytes(48).toString('base64url');
 const url=new URL('https://accounts.google.com/o/oauth2/v2/auth');
 for(const [k,v] of Object.entries({client_id:c.clientId,redirect_uri:c.redirect,response_type:'code',scope:gmailScopes.join(' '),access_type:'offline',prompt:'consent select_account',login_hint:c.email,state,code_challenge:proof(verifier),code_challenge_method:'S256'}))url.searchParams.set(k,v);
 return {url:url.toString(),cookie:seal(c.key,JSON.stringify({state,verifier,expires:Date.now()+600000}),user+':oauth')};
}
export function verifyState(c:Config,user:string,cookie:string,state:string){
 try{const data=JSON.parse(unseal(c.key,cookie,user+':oauth'));
 const a=Buffer.from(data.state),b=Buffer.from(state);if(a.length!==b.length||!timingSafeEqual(a,b)||data.expires<Date.now()||typeof data.verifier!=='string')throw Error();
 return data.verifier as string;}catch{throw new GmailError('The Gmail authorization expired or is invalid. Try again.',400);}
}
async function google<T>(url:string,init:RequestInit={}):Promise<T>{
 let response:Response;try{response=await fetch(url,{...init,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});}catch{throw new GmailError('Google did not respond. Check Gmail before retrying any send.',502);}
 if(!response.ok)throw new GmailError(response.status===401?'Gmail authorization expired. Reconnect your business account.':'Google rejected the request. Check Gmail before retrying a send.',response.status===401?401:502);
 try{return await response.json() as T;}catch{throw new GmailError('Google response could not be verified.',502);}
}
type Token={access_token:string;refresh_token?:string;scope?:string;expires_in:number};
async function token(c:Config,input:Record<string,string>){
 return google<Token>('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({...input,client_id:c.clientId,client_secret:c.secret})});
}
const api=(access:string,path:string,init:RequestInit={})=>google('https://gmail.googleapis.com/gmail/v1/users/me/'+path,{...init,headers:{Authorization:'Bearer '+access,...init.headers}});
async function profile(access:string){return await api(access,'profile') as {emailAddress:string};}
export async function connect(db:SupabaseClient,c:Config,user:string,code:string,verifier:string){
 const t=await token(c,{code,code_verifier:verifier,grant_type:'authorization_code',redirect_uri:c.redirect});
 if(!t.refresh_token||!gmailScopes.every(s=>t.scope?.split(' ').includes(s)))throw new GmailError('Grant both requested Gmail permissions and try again.');
 const p=await profile(t.access_token);if(p.emailAddress?.toLowerCase()!==c.email)throw new GmailError('Wrong Google account. Select your business mailbox.');
 const r=await db.from(CONNECTION).upsert({user_id:user,email:c.email,refresh_cipher:seal(c.key,t.refresh_token,user+':'+c.email),connected_at:new Date().toISOString()},{onConflict:'user_id'});
 if(r.error)throw new GmailError('The connection could not be stored.',503);
}
export async function connection(db:SupabaseClient,c:Config){
 const r=await db.from(CONNECTION).select('email,refresh_cipher,connected_at').eq('user_id',c.owner).maybeSingle();
 if(r.error)throw new GmailError('Gmail storage is not configured.',503);
 if(!r.data||r.data.email!==c.email)return null;return r.data;
}
async function access(db:SupabaseClient,c:Config){
 const r=await connection(db,c);if(!r)throw new GmailError('Connect your business Gmail first.',409);
 const t=await token(c,{refresh_token:unseal(c.key,r.refresh_cipher,c.owner+':'+c.email),grant_type:'refresh_token'});
 if(!t.access_token)throw new GmailError('Gmail authorization expired.',401);
 // The configured business address, not the LevelUp login or another Google account.
 if((await profile(t.access_token)).emailAddress?.toLowerCase()!==c.email)throw new GmailError('The connected mailbox does not match your business address.',403);
 return t.access_token;
}
export async function disconnect(db:SupabaseClient,c:Config){
 const r=await connection(db,c);if(r){const response=await fetch('https://oauth2.googleapis.com/revoke',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({token:unseal(c.key,r.refresh_cipher,c.owner+':'+c.email)}),redirect:'error',signal:AbortSignal.timeout(12000)});if(!response.ok&&response.status!==400)throw new GmailError('Google revocation failed; retry before disconnecting.',502);}
 const del=await db.from(CONNECTION).delete().eq('user_id',c.owner);if(del.error)throw new GmailError('Disconnect could not be saved.',503);
}
export async function sendApproved(db:SupabaseClient,c:Config,id:string,version:number){
 const l=await db.from('levelupos_sales_prospects').select('*').eq('id',id).eq('user_id',c.owner).maybeSingle();
 if(l.error||!l.data)throw new GmailError('Prospect unavailable.',404);
 const lead=l.data as Prospect;if(lead.version!==version||lead.draft.channel!=='email')throw new GmailError('Refresh the saved email before sending.',409);
 const delivery=randomUUID();const raw=rawMail(c.email,lead.draft.destination,lead.draft.subject,lead.draft.body,delivery);
 // Validate existing approval, follow-up eligibility and exact version before obtaining a reservation.
 try{changesFor(lead,{kind:'record_contact'},new Date().toISOString());}catch{throw new GmailError('Approve the saved email and wait until the follow-up is due.',409);}
 if(lead.stage==='contacted')await conversations(db,c,id);
 const a=await access(db,c);
 const reserved=await db.rpc('levelupos_gmail_claim',{p_user:c.owner,p_prospect:id,p_version:version,p_delivery:delivery});
 if(reserved.error||reserved.data!==true)throw new GmailError('Send blocked: stale approval, opt-out, prior attempt, or daily send limit. Refresh or review Gmail.',409);
 let receipt:{id:string;threadId:string};
 try{receipt=await api(a,'messages/send',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({raw})}) as typeof receipt;
 if(!receipt.id||!receipt.threadId)throw Error('Missing receipt');
 }catch{
  await db.from(DELIVERIES).update({status:'uncertain'}).eq('user_id',c.owner).eq('id',delivery).eq('status','reserved');
  throw new GmailError('Send outcome uncertain. Check Gmail Sent; this approval cannot be retried automatically.',502);
 }
 const saved=await db.rpc('levelupos_gmail_finish',{p_user:c.owner,p_delivery:delivery,p_message:receipt.id,p_thread:receipt.threadId});
 if(saved.error||!saved.data)throw new GmailError('Gmail accepted the email, but the CRM receipt could not be confirmed. Do not resend; check Gmail Sent.',502);
 return {recorded:saved.data==='sent',receipt:delivery};
}
export async function conversations(db:SupabaseClient,c:Config,id:string){
 const d=await db.from(DELIVERIES).select('id,recipient,thread_id,message_id,status,created_at').eq('user_id',c.owner).eq('prospect_id',id).order('created_at',{ascending:false}).limit(5);
 if(d.error)throw new GmailError('Email history unavailable.',503);
 const rows=d.data??[];
 const pending=rows.filter(x=>['reserved','uncertain'].includes(x.status)&&Date.now()-Date.parse(x.created_at)>120000);
 let a:string|undefined;
 if(pending.length){
  a=await access(db,c);
  for(const row of pending){
   const mid=row.id+'@'+c.email.split('@')[1],q=new URLSearchParams({q:'in:sent rfc822msgid:'+mid,maxResults:'2'});
   const hits=await api(a,'messages?'+q) as {messages?:{id:string}[]};
   if(hits.messages?.length!==1)continue;
   const m=await api(a,'messages/'+encodeURIComponent(hits.messages[0].id)+'?format=metadata') as GmailMessage;
   if(!m.labelIds?.includes('SENT')||sender(header(m,'From'))!==c.email||sender(header(m,'To'))!==row.recipient.toLowerCase()||header(m,'Message-ID').replace(/[<>]/g,'')!==mid||!m.threadId)continue;
   const r=await db.rpc('levelupos_gmail_finish',{p_user:c.owner,p_delivery:row.id,p_message:m.id,p_thread:m.threadId});
   if(!r.error&&r.data){row.status=r.data;row.thread_id=m.threadId;row.message_id=m.id;}
  }
 }
 const sent=rows.filter(x=>x.thread_id&&x.message_id);
 if(!sent.length)return {deliveries:rows.map(x=>({id:x.id,status:x.status,created_at:x.created_at})),messages:[]};
 a=a??await access(db,c);const messages=[];let foundReply:string|null=null,optOut=false;
 for(const row of sent){
  const t=await api(a,'threads/'+encodeURIComponent(row.thread_id)+'?format=full') as {messages:GmailMessage[]};
  const original=t.messages?.find(m=>m.id===row.message_id&&m.labelIds?.includes('SENT'));
  if(!original)continue;
  for(const m of (t.messages??[]).slice(0,100)){
   if(m.id!==original.id&&!replyCandidate(m,row.recipient,c.email,original))continue;
   const text=plainText(m.payload),at=new Date(Number(m.internalDate));if(!Number.isFinite(at.getTime()))continue;
   const inbound=m.id!==original.id;
   if(inbound&&(!foundReply||at.toISOString()<foundReply))foundReply=at.toISOString();
   // Only explicit opt-out commands in a short, unquoted first line; never infer intent from quoted history.
   if(inbound&&/^(?:unsubscribe|remove me from your (?:list|mailing list)|please (?:do not|don't) contact me(?: again)?)[.!]?$/i.test(text.split('\n')[0].trim()))optOut=true;
   messages.push({id:m.id,at:at.toISOString(),from:sender(header(m,'From')),subject:header(m,'Subject').slice(0,300),text,inbound});
  }
 }
 if(foundReply){
  const current=await db.from('levelupos_sales_prospects').select('id,version,stage,replied_at').eq('user_id',c.owner).eq('id',id).maybeSingle();
  const l=current.data;if(l&&(l.stage==='contacted'||(optOut&&l.stage==='replied'))){
   const updated=await db.from('levelupos_sales_prospects').update({stage:optOut?'opt_out':'replied',replied_at:l.replied_at??foundReply,approved_at:null,version:l.version+1,updated_at:new Date().toISOString()}).eq('user_id',c.owner).eq('id',id).eq('version',l.version).eq('stage',l.stage);if(updated.error)throw new GmailError('Reply found but CRM update failed. Refresh and retry.',503);
  }
 }
 return {deliveries:rows.map(x=>({id:x.id,status:x.status,created_at:x.created_at})),messages:[...new Map(messages.map(m=>[m.id,m])).values()].sort((a,b)=>a.at.localeCompare(b.at))};
}
