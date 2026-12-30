'use client';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {supabase} from '@auth/supabaseClient';
import PushControl from '../ask/PushControl';

type Settings={daily_report:boolean;alerts:boolean;alert_above_usd:number;block_paid:boolean};
const defaults:Settings={daily_report:true,alerts:true,alert_above_usd:0,block_paid:false};
export default function CostControls({owner,settings,month}:{owner:string;settings:Settings|null;month:string}) {
 const router=useRouter();
 const [cfg,setCfg]=useState(settings??defaults);
 const [provider,setProvider]=useState('railway');
 const [amount,setAmount]=useState('');
 const [note,setNote]=useState('');
 const [status,setStatus]=useState('');
 const [busy,setBusy]=useState(false);
 async function saveSettings(){
  setBusy(true);setStatus('');
  const {error}=await supabase.from('levelupos_cost_settings').upsert({user_id:owner,...cfg},{onConflict:'user_id'});
  setStatus(error?'Unable to save settings.':'Cost controls saved.');
  setBusy(false);if(!error)router.refresh();
 }
 async function saveInvoice(){
  if(amount.trim()===''||!Number.isFinite(Number(amount))||Number(amount)<0){setStatus('Enter a valid invoice amount.');return;}
  setBusy(true);setStatus('');
  const {error}=await supabase.from('levelupos_provider_costs').upsert({
    user_id:owner,month,provider,confirmed_usd:Number(amount),source_note:note.trim(),updated_at:new Date().toISOString()
  },{onConflict:'user_id,month,provider'});
  setStatus(error?'Could not save invoice.':'Invoice recorded separately from bank payments.');
  setBusy(false);if(!error){setAmount('');setNote('');router.refresh();}
 }
 return <div className="space-y-4">
  <section className="rounded-2xl border border-slate-500/30 p-4 space-y-3">
   <h2 className="text-lg font-bold">Cost notifications</h2>
   {!settings&&<p className="text-sm">Save to turn on app monitoring.</p>}
   <label className="flex items-center justify-between gap-2">Daily report · 9 PM Eastern<input type="checkbox" checked={cfg.daily_report} onChange={e=>setCfg({...cfg,daily_report:e.target.checked})}/></label>
   <label className="flex items-center justify-between gap-2">New cost and unpriced-usage alerts<input type="checkbox" checked={cfg.alerts} onChange={e=>setCfg({...cfg,alerts:e.target.checked})}/></label>
   <label className="flex items-center justify-between gap-2">Daily API alert threshold ($)<input className="w-28 border rounded-lg bg-transparent p-2" type="number" min="0" max="1000" step=".000001" value={cfg.alert_above_usd} onChange={e=>setCfg({...cfg,alert_above_usd:Number(e.target.value)})}/></label>
   <label className="flex items-center justify-between gap-2">Pause new paid AI requests<input type="checkbox" checked={cfg.block_paid} onChange={e=>setCfg({...cfg,block_paid:e.target.checked})}/></label>
   <p className="text-xs opacity-75">Pause applies to controlled app requests; already-running or external jobs may still incur costs. The threshold alerts but does not cap an in-flight request.</p>
   <button disabled={busy} onClick={saveSettings} className="rounded-lg bg-amber-400 text-slate-950 font-semibold px-4 py-2">Save controls</button>
   <div className="space-y-2 text-sm [&_button]:border [&_button]:rounded-lg [&_button]:px-3 [&_button]:py-2"><PushControl owner={owner}/></div>
  </section>
  <details className="rounded-2xl border border-slate-500/30 p-4 space-y-3">
   <summary className="font-semibold cursor-pointer">Reconcile a provider invoice</summary>
   <p className="text-sm">Add a verified monthly provider total. It will not be added again to bank payments.</p>
   <label className="block text-sm">Provider<select className="block w-full p-2 rounded-lg border bg-transparent" value={provider} onChange={e=>setProvider(e.target.value)}>
    {['railway','openai','chatgpt','vercel','supabase','squarespace','n8n','github','google','other'].map(x=><option key={x} value={x}>{x}</option>)}
   </select></label>
   <label className="block text-sm">Invoice total ($)<input className="block w-full p-2 rounded-lg border bg-transparent" type="number" min="0" step=".0001" value={amount} onChange={e=>setAmount(e.target.value)}/></label>
   <label className="block text-sm">Billing period or source (optional)<input className="block w-full p-2 rounded-lg border bg-transparent" maxLength={220} value={note} onChange={e=>setNote(e.target.value)} placeholder="Provider dashboard, no credentials"/></label>
   <button disabled={busy} onClick={saveInvoice} className="rounded-lg border px-4 py-2 font-semibold">Save {month.slice(0,7)} invoice</button>
  </details>
  {status&&<p role="status" className="text-sm">{status}</p>}
 </div>;
}
