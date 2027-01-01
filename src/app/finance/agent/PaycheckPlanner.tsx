'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@auth/supabaseClient';
import { calculatePaycheckForecast, parsePlannerDraft, PAYCHECK_PLANNER_SOURCE, type Entry, type PlannerDraft } from '@/lib/finance/paycheckForecast';

const field = 'min-w-0 w-full rounded-lg border border-slate-500/40 bg-transparent p-2 text-sm';
const btn = 'rounded-lg border border-slate-500/40 px-3 py-2 text-sm font-medium hover:bg-slate-500/10 disabled:opacity-50';
const money = (c: number) => new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(c/100);
const day = () => { const parts = new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()); const part=(type:string)=>parts.find(p=>p.type===type)?.value; return [part('year'),part('month'),part('day')].join('-'); };
function emptyDraft(): PlannerDraft {
  const openingDate=day();
  const end = new Date(openingDate+'T12:00:00Z');
  end.setUTCMonth(end.getUTCMonth()+2,0);
  return {openingDate,openingBalance:'',endDate:end.toISOString().slice(0,10),entries:[],openingConfirmed:false,commitmentsConfirmed:false,payConfirmed:false};
}
export default function PaycheckPlanner() {
  const [draft,setDraft]=useState<PlannerDraft>(emptyDraft);
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [message,setMessage]=useState('');
  useEffect(()=>{
    let alive=true;
    void (async()=>{
      try {
        const {data:{user},error:authError}=await supabase.auth.getUser();
        if(authError||!user) throw new Error('Sign in to load your private plan.');
        const {data,error}=await supabase.from('insights').select('insight_data').eq('user_id',user.id)
          .eq('insight_type','cashflow_forecast').eq('insight_data->>source',PAYCHECK_PLANNER_SOURCE)
          .order('generated_at',{ascending:false}).limit(1);
        if(error) throw error;
        const loaded=parsePlannerDraft(data?.[0]?.insight_data?.draft);
        if(alive&&loaded) {
          // Saved cash and bill facts become stale. Re-confirm before projecting.
          setDraft({...loaded,openingConfirmed:false,commitmentsConfirmed:false,payConfirmed:false});
          setMessage('Saved plan loaded. Reconfirm the current cash and outstanding bills before forecasting.');
        }
      } catch { if(alive) setMessage('Could not load the saved plan. You can enter a new draft.'); }
      finally {if(alive) setLoading(false);}
    })();
    return ()=>{alive=false;};
  },[]);
  const update=(change:Partial<PlannerDraft>)=>setDraft(d=>({...d,...change,openingConfirmed:false,commitmentsConfirmed:false,payConfirmed:false}));
  const patchEntry=(id:string,change:Partial<Entry>)=>setDraft(d=>({...d,entries:d.entries.map(e=>e.id===id?{...e,...change}:e),commitmentsConfirmed:false,payConfirmed:false}));
  const add=(kind: Entry['kind'])=>setDraft(d=>({...d,entries:[...d.entries,{id:crypto.randomUUID(),date:d.openingDate,label:'',amount:'',kind}],commitmentsConfirmed:false,payConfirmed:false}));
  const result=calculatePaycheckForecast(draft);
  async function save() {
    setSaving(true);setMessage('');
    try {
      const valid=parsePlannerDraft(draft);
      if(!valid) throw new Error('Review the plan fields.');
      const {data:{user},error:authError}=await supabase.auth.getUser();
      if(authError||!user) throw new Error('Not signed in.');
      const {error}=await supabase.from('insights').insert({
        user_id:user.id,month:valid.endDate.slice(0,7),insight_type:'cashflow_forecast',
        severity:result.forecast&&result.forecast.minimumCents<0?'warning':'info',
        insight_data:{source:PAYCHECK_PLANNER_SOURCE,draft:valid,confirmed:!!result.forecast,
          // A paycheck-based balance is not the legacy projected monthly cash-flow measure.
          paycheck_projection:result.forecast,coverage:result.reason??'User-confirmed inputs; projection, not bank balance.'}
      });
      if(error) throw error;
      setMessage('Private plan saved. This does not change your accounts or active budgets.');
    }catch {setMessage('Could not save the plan. Your inputs remain on this page; retry when connected.');}
    finally {setSaving(false);}
  }
  return <section className="rounded-2xl border border-slate-500/35 space-y-4 p-4 sm:p-5" aria-label="Paycheck cash-flow planner">
    <header><h2 className="text-xl font-bold">Paycheck plan</h2><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Plan bills and other cash movements by date. Use available cash after any already reflected payments. Include unpaid commitments and expected income only; do not enter card purchases and repayments twice.</p></header>
    <Link className="text-sm font-medium underline" href="/finance/concierge/budget">Review monthly budget</Link>
    {loading?<p role="status">Loading your private plan…</p>:<>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="space-y-1 text-sm">Cash as of<input type="date" className={field} value={draft.openingDate} onChange={e=>update({openingDate:e.target.value})}/></label>
        <label className="space-y-1 text-sm">Available cash (USD)<input inputMode="decimal" className={field} value={draft.openingBalance} placeholder="Enter bank-confirmed cash" onChange={e=>update({openingBalance:e.target.value})}/></label>
        <label className="space-y-1 text-sm">Forecast through<input type="date" className={field} value={draft.endDate} onChange={e=>update({endDate:e.target.value})}/></label>
      </div>
      <div className="space-y-2">
        <div className="flex flex-wrap gap-2"><button disabled={draft.entries.length>=100} className={btn} onClick={()=>add('income')}>+ Paycheck / income</button><button disabled={draft.entries.length>=100} className={btn} onClick={()=>add('outflow')}>+ Bill / cash allocation</button></div>
        {draft.entries.map((e,i)=><div key={e.id} className="grid grid-cols-2 gap-2 rounded-lg border border-slate-500/25 p-3 sm:grid-cols-5">
          <label className="col-span-2 text-xs space-y-1 sm:col-span-1">Due / receipt date<input aria-label={'Date '+(i+1)} type="date" className={field} value={e.date} onChange={v=>patchEntry(e.id,{date:v.target.value})}/></label>
          <label className="text-xs space-y-1 col-span-2 sm:col-span-1">Label<input className={field} maxLength={100} value={e.label} onChange={v=>patchEntry(e.id,{label:v.target.value})}/></label>
          <label className="text-xs space-y-1">Type<select className={field} value={e.kind} onChange={v=>patchEntry(e.id,{kind:v.target.value as Entry['kind']})}><option value="income">Income</option><option value="outflow">Outflow</option></select></label>
          <label className="text-xs space-y-1">Amount (USD)<input className={field} inputMode="decimal" value={e.amount} onChange={v=>patchEntry(e.id,{amount:v.target.value})}/></label>
          <button className={btn+' self-end col-span-2 sm:col-span-1'} aria-label={'Remove entry '+(i+1)} onClick={()=>update({entries:draft.entries.filter(x=>x.id!==e.id)})}>Remove</button>
        </div>)}
      </div>
      <div className="space-y-2 text-sm">
        <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={draft.openingConfirmed} onChange={e=>setDraft(d=>({...d,openingConfirmed:e.target.checked}))}/>I verified the available balance and which payments or deposits it already includes.</label>
        <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={draft.payConfirmed} onChange={e=>setDraft(d=>({...d,payConfirmed:e.target.checked}))}/>I verified the pay dates and amounts expected during this period (including if none).</label>
        <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={draft.commitmentsConfirmed} onChange={e=>setDraft(d=>({...d,commitmentsConfirmed:e.target.checked}))}/>I included all unpaid bills, essentials, debt payments and other planned cash allocations through the end date.</label>
      </div>
      {result.forecast?<div className="rounded-xl bg-slate-500/10 p-3 space-y-3">
        <p className="text-sm font-semibold">Projected balance based on your confirmed inputs — not a bank balance or a spending limit.</p>
        <div className="grid gap-3 sm:grid-cols-2"><div><p className="text-xs">Projected ending cash</p><p className="text-xl font-bold tabular-nums">{money(result.forecast.endingCents)}</p></div><div><p className="text-xs">Lowest projected cash</p><p className="text-xl font-bold tabular-nums">{money(result.forecast.minimumCents)}</p></div></div>
        {result.forecast.minimumCents<0&&<p className="text-sm text-red-600 dark:text-red-400 font-medium">Potential shortfall in this plan. Review timing and obligations before committing new spending.</p>}
        <div className="overflow-x-auto"><table className="w-full text-sm tabular-nums"><thead><tr><th className="text-left">Date / item</th><th className="text-right">Change</th><th className="text-right">Projected cash</th></tr></thead><tbody>{result.forecast.rows.map(e=><tr key={e.id} className="border-t border-slate-500/20"><td className="py-2">{e.date}<br/>{e.label}</td><td className="text-right">{e.kind==='income'?'+':'−'}{money(e.amountCents)}</td><td className="text-right">{money(e.balanceCents)}</td></tr>)}</tbody></table></div>
        <p className="text-xs text-slate-500">Same-day outflows are placed before receipts to flag timing risk.</p>
      </div>:<p role="status" className="text-sm rounded-lg bg-amber-500/10 p-3">{result.reason} No spendable cash figure is calculated.</p>}
      <button type="button" className={btn} disabled={saving} onClick={()=>void save()}>{saving?'Saving…':result.forecast?'Save confirmed plan':'Save draft'}</button>
      {message&&<p className="text-sm" role="status">{message}</p>}
    </>}
  </section>;
}
