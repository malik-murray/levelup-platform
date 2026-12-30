'use client';
import {useCallback,useEffect,useState} from 'react';
import type {Prospect} from '@/lib/levelupos/sales';
export type MailStatus={configured:boolean;connected:boolean;email?:string;review?:number};
const route='/api/levelupos/gmail';
const button='min-h-11 rounded-lg border border-slate-500/50 px-3 py-2 text-sm font-semibold hover:border-amber-500 disabled:opacity-40';
const primary=button+' bg-amber-400 text-slate-950';
async function call<T>(url:string,body?:unknown):Promise<T>{
 const r=await fetch(url,{cache:'no-store',...(body!==undefined?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
 const d=await r.json();if(!r.ok)throw Error(d.error??'Gmail unavailable.');return d;
}
export function useGmail(){
 const [status,setStatus]=useState<MailStatus|null>(null),[error,setError]=useState('');
 const refresh=useCallback(async()=>{try{setStatus(await call<MailStatus>(route));setError('');}catch(e){setError(e instanceof Error?e.message:'Gmail unavailable.');}},[]);
 useEffect(()=>{let live=true;void call<MailStatus>(route).then(v=>{if(live){setStatus(v);setError('');}},e=>{if(live)setError(e instanceof Error?e.message:'Gmail unavailable.');});return()=>{live=false;};},[]);
 return {status,error,refresh};
}
export function GmailPanel({status,error,refresh}:{status:MailStatus|null;error:string;refresh:()=>Promise<void>}){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 useEffect(()=>{
  const url=new URL(window.location.href),result=url.searchParams.get('gmail');
  if(result==='connected'||result==='error'){
   // Avoid displaying or retaining any authorization code, state or provider response.
   setMessage(result==='connected'?'Business Gmail connected.':'Google connection could not be completed. Confirm the business account, both Gmail permissions, and the registered callback URL, then try again.');
   url.searchParams.delete('gmail');window.history.replaceState(window.history.state,'',url.toString());
  }
 },[]);
 async function action(kind:'connect'|'disconnect'){
  setBusy(true);setMessage('');
  try{if(kind==='connect'){const r=await call<{url:string}>(route+'/authorize',{});window.location.assign(r.url);}
  else{await call(route,{kind});await refresh();setMessage('Gmail disconnected. CRM history is retained.');}}
  catch(e){setMessage(e instanceof Error?e.message:'Connection unavailable.');}finally{setBusy(false);}
 }
 return <section className="mt-4 rounded-2xl border border-slate-500/30 p-4" aria-label="Gmail connection">
  <div className="flex flex-wrap items-center justify-between gap-3">
   <div className="min-w-0"><h2 className="font-semibold">Business Gmail</h2>
    <p className="mt-1 break-words text-sm">{!status?(error?'Gmail connection unavailable':'Checking connection…'):!status.configured?'Google OAuth setup required':status.connected?'Connected · '+status.email:'Not connected · '+status.email}</p>
   </div>
   {status?.configured&&<div className="flex flex-wrap gap-2">{status.connected&&<button type="button" className={button} disabled={busy} onClick={()=>void action('connect')}>Reconnect Gmail</button>}<button type="button" className={status.connected?button:primary} disabled={busy} onClick={()=>void action(status.connected?'disconnect':'connect')}>{status.connected?'Disconnect Gmail':'Connect Gmail'}</button></div>}
  </div>
  {status?.connected&&<p className="mt-2 text-xs opacity-75">Use the email queue to review and send approved drafts. Up to 20 per batch and 100 attempts per rolling 24 hours. Replies are checked in tracked conversations.</p>}
  {!!status?.review&&<p className="mt-2 text-sm text-amber-700 dark:text-amber-300">{status.review} delivery attempt(s) require manual reconciliation. Do not resend until checked in Gmail.</p>}
  {(message||error)&&<p role="status" className="mt-2 text-sm">{message||error}</p>}
 </section>;
}
type MailHistory={deliveries:{id:string;status:string;created_at:string}[];messages:{id:string;at:string;from:string;subject:string;text:string;inbound:boolean}[]};
export function GmailLead({lead,connected,eligible,busy,send,refresh}:{lead:Prospect;connected:boolean;eligible:boolean;busy:boolean;send:(id:string,version:number)=>Promise<void>;refresh:()=>Promise<void>}){
 const [confirm,setConfirm]=useState(false),[history,setHistory]=useState<MailHistory|null>(null),[loading,setLoading]=useState(false),[error,setError]=useState('');
 async function historyAction(){setLoading(true);setError('');try{setHistory(await call<MailHistory>(route,{kind:'conversations',id:lead.id}));}catch(e){setError(e instanceof Error?e.message:'Email history unavailable.');}finally{setLoading(false);}}
 return <section className="mt-4 rounded-xl border border-slate-500/40 p-3 space-y-3" aria-label="Prospect Gmail">
  <h3 className="font-semibold">Gmail outreach</h3>
  {connected?<button type="button" className={primary} disabled={!eligible||busy||loading} onClick={()=>setConfirm(true)}>Send approved email</button>:<p className="text-sm opacity-75">Connect your business Gmail above to send here.</p>}
  {confirm&&connected&&<div className="rounded-xl border border-amber-500/60 p-3 space-y-2" role="group" aria-label="Confirm email send">
   <p className="font-semibold">Send this saved email now?</p><p className="break-words text-sm">To: {lead.draft.destination}</p><p className="break-words text-sm">Subject: {lead.draft.subject}</p>
   <p className="text-xs opacity-75">This sends a real email. No automatic resend if Google cannot confirm the outcome.</p>
   <div className="flex flex-wrap gap-2"><button type="button" className={primary} disabled={!eligible||busy} onClick={async()=>{setConfirm(false);await send(lead.id,lead.version);}}>Confirm &amp; send</button><button type="button" className={button} onClick={()=>setConfirm(false)} disabled={busy}>Cancel</button></div>
  </div>}
  {connected&&<button className={button} type="button" disabled={busy||loading} onClick={()=>void historyAction()}>{loading?'Checking…':'View conversation & sync replies'}</button>}
  {error&&<p role="alert" className="text-sm">{error}</p>}
  {history&&<div className="space-y-2">
   <p className="text-sm">Tracked deliveries: {history.deliveries.length}. {history.deliveries.filter(d=>['reserved','uncertain','sent_review'].includes(d.status)).length} need review.</p>
   {!history.messages.length&&<p className="text-sm opacity-75">No tracked message history yet.</p>}
   {history.messages.map(m=><details key={m.id} className="rounded-lg border border-slate-500/30 p-2 break-words"><summary className="cursor-pointer text-sm font-medium">{m.inbound?'Reply':'Sent'} · {m.subject||'(No subject)'}</summary>
    <p className="mt-2 text-xs">{m.from} · {new Date(m.at).toLocaleString()}</p><p className="mt-2 text-sm whitespace-pre-wrap break-words">{m.text||'No plain-text body available.'}</p>
   </details>)}
   <button className={button} onClick={()=>void refresh()} type="button">Refresh CRM status</button>
  </div>}
 </section>;
}
