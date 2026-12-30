'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {CHIEF_CHANGED} from '@/lib/levelupos/chief-client';
import type {ReviewInbox,ReviewRow,ReviewSummary} from '@/lib/finance/transaction-review';
const primary='min-h-11 rounded-xl bg-amber-400 px-4 py-2 font-semibold text-slate-950 disabled:opacity-40';
const secondary='min-h-11 rounded-xl border border-slate-500/40 px-3 py-2 text-sm font-medium disabled:opacity-40';
const field='min-h-11 w-full rounded-xl border border-slate-500/45 bg-transparent px-3 py-2';
const box='rounded-2xl border border-slate-500/30 p-4';
const changeEvent='levelup-review-changed';
function usd(n:number){return new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n);}
function amountLabel(row:ReviewRow){const currency=row.iso_currency_code||'USD';try{return new Intl.NumberFormat('en-US',{style:'currency',currency}).format(Number(row.amount));}catch{return String(row.amount)+' '+currency;}}
export function ReviewPreview({detailed=false}:{detailed?:boolean}){
 const [summary,setSummary]=useState<ReviewSummary|null>(null),[error,setError]=useState(false);
 const refresh=useCallback(async()=>{try{const r=await fetch('/api/finance/review?summary=1',{cache:'no-store'});if(!r.ok)throw Error();setSummary(await r.json());setError(false);}catch{setError(true);}},[]);
 useEffect(()=>{void refresh();const tick=()=>{if(!document.hidden)void refresh();};const timer=window.setInterval(tick,60000);window.addEventListener('focus',tick);window.addEventListener(changeEvent,tick);return()=>{clearInterval(timer);window.removeEventListener('focus',tick);window.removeEventListener(changeEvent,tick);};},[refresh]);
 return <section aria-label="Transaction review" className={box+' space-y-2'}><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold">Transaction review</h3><Link href="/finance/review" className="text-sm font-semibold text-amber-600 dark:text-amber-300">Review inbox →</Link></div>
 {error?<p className="text-xs opacity-70">Ledger review availability could not be checked.</p>:!summary?<p className="text-xs opacity-70">Checking transactions…</p>:<><p className="text-sm"><strong>{summary.review_count}</strong> awaiting review · {summary.ready_count} ready to confirm</p>{detailed&&<div className="grid gap-2 sm:grid-cols-3"><div className="rounded-xl bg-slate-500/10 p-3"><p className="text-xs opacity-75">MTD ledger spending</p><p className="text-xl font-bold">{usd(summary.ledger_spend)}</p></div><div className="rounded-xl bg-slate-500/10 p-3"><p className="text-xs opacity-75">MTD ledger income</p><p className="text-xl font-bold">{usd(summary.ledger_income)}</p></div><div className="rounded-xl bg-amber-500/10 p-3"><p className="text-xs opacity-75">MTD posted spend awaiting review</p><p className="text-xl font-bold">{usd(summary.unreviewed_spend)}</p></div></div>}{detailed&&<p className="text-xs opacity-70">USD and unspecified-currency entries; excludes marked transfers and pending charges. Unreviewed charges are separate from the ledger. Weekly ChatGPT Finances reports remain independent snapshots.</p>}</>}
 </section>;
}
type Draft={id:string;version:number;name:string;note:string;category_id:string|null;is_transfer:boolean};
function draftFrom(row:ReviewRow):Draft{return {id:row.id,version:row.version,name:row.draft_name??row.source_name??row.source_note??'Bank transaction',note:row.draft_note??row.source_note??'',category_id:row.draft_name!==null?row.draft_category_id:row.suggested_category_id,is_transfer:row.draft_is_transfer??row.bank_transfer};}
export default function ReviewPanel(){
 const [data,setData]=useState<ReviewInbox|null>(null),[draft,setDraft]=useState<Draft|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[filter,setFilter]=useState<'all'|'posted'|'pending'>('all');const lock=useRef(false),sequence=useRef(0);
 const refresh=useCallback(async()=>{if(lock.current)return;const seq=++sequence.current;try{const r=await fetch('/api/finance/review',{cache:'no-store'}),d=await r.json();if(!r.ok)throw Error(d.error);if(seq===sequence.current){setData(d);setError('');}}catch(e){if(seq===sequence.current)setError(e instanceof Error?e.message:'Review inbox unavailable.');}},[]);
 useEffect(()=>{void refresh();const tick=()=>{if(!document.hidden)void refresh();};const t=window.setInterval(tick,30000);window.addEventListener('focus',tick);return()=>{++sequence.current;clearInterval(t);window.removeEventListener('focus',tick);};},[refresh]);
 const current=draft?data?.rows.find(r=>r.id===draft.id):undefined;
 const stale=!!draft&&(!current||draft.version!==current.version);
 const visible=(data?.rows??[]).filter(x=>filter==='all'||(filter==='pending'?x.pending:!x.pending));
 const account=new Map(data?.accounts.map(a=>[a.id,a.name])??[]);
 async function submit(confirm:boolean){if(!draft||stale||lock.current)return;lock.current=true;++sequence.current;setBusy(true);setError('');setNotice('');
  try{const r=await fetch('/api/finance/review',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...draft,confirm})});const result=await r.json();if(!r.ok)throw Error(result.error);if(result.inbox)setData(result.inbox);setDraft(null);setNotice(confirm?'Confirmed and saved to your transaction ledger.':'Review edits saved. The transaction remains outside your ledger.');window.dispatchEvent(new Event(changeEvent));window.dispatchEvent(new Event(CHIEF_CHANGED));}
  catch(e){setError(e instanceof Error?e.message:'Unable to save review.');}finally{lock.current=false;setBusy(false);void refresh();}
 }
 return <div className="space-y-4">
  <header className="space-y-3"><h1 className="text-3xl font-bold">Review transactions</h1><p className="text-sm opacity-75">Review bank activity before it enters your budgeting ledger. Bank amounts and dates stay intact; edit the name, category, note or transfer classification.</p><div className="flex flex-wrap gap-2"><button className={secondary} onClick={()=>void refresh()}>Refresh inbox</button><Link className={secondary} href="/levelupos/ask">Enable phone notifications</Link></div></header>
  {error&&<p role="alert" className="rounded-xl border border-rose-500/50 p-3 text-sm">{error}</p>}{notice&&<p role="status" className="rounded-xl bg-emerald-500/10 p-3 text-sm text-emerald-600 dark:text-emerald-300">{notice}</p>}
  {data&&<section className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Review counts"><div className={box}><p className="text-xs opacity-75">Awaiting review</p><p className="text-2xl font-bold">{data.summary.review_count}</p></div><div className={box}><p className="text-xs opacity-75">Posted · confirm now</p><p className="text-2xl font-bold">{data.summary.ready_count}</p></div><div className={box}><p className="text-xs opacity-75">MTD ledger spend</p><p className="text-xl font-bold">{usd(data.summary.ledger_spend)}</p></div><div className={box}><p className="text-xs opacity-75">MTD unreviewed spend</p><p className="text-xl font-bold">{usd(data.summary.unreviewed_spend)}</p></div></section>}
  <div className="flex flex-wrap gap-2" aria-label="Transaction filter">{(['all','posted','pending'] as const).map(x=><button key={x} className={secondary+(x===filter?' bg-amber-500/20':'')} aria-pressed={x===filter} onClick={()=>setFilter(x)}>{x==='all'?'All':x==='posted'?'Ready to confirm':'Bank pending'}</button>)}</div>
  {!data?<p className="text-sm opacity-70">Loading inbox…</p>:!visible.length?<section className={box}><p className="font-semibold">No transactions in this view.</p><p className="mt-1 text-sm opacity-70">New Plaid transactions will appear here as your bank sends updates.</p></section>:<ul className="space-y-2">{visible.map(row=><li key={row.id} className={box}>
   <div className="flex items-start justify-between gap-3"><div className="min-w-0 flex-1"><p className="text-xs opacity-70">{row.date} · {account.get(row.account_id)??'Connected account'}</p><p className="break-words font-semibold">{row.draft_name??row.source_name??row.source_note??'Bank transaction'}</p><p className="text-xs opacity-70">{row.pending?'Pending at bank':'Posted · awaiting confirmation'}{row.draft_name!==null?' · Draft saved':''}</p></div><div className="text-right"><p className="font-bold tabular-nums">{amountLabel(row)}</p><button className={secondary+' mt-1'} onClick={()=>{setDraft(draft?.id===row.id?null:draftFrom(row));setError('');}}>{draft?.id===row.id?'Close':'Review'}</button></div></div>
   {draft?.id===row.id&&<form className="mt-4 space-y-3 border-t border-slate-500/20 pt-4" aria-label="Review transaction form" onSubmit={e=>{e.preventDefault();void submit(!row.pending);}}>
    {stale&&<p role="alert" className="text-sm text-amber-600 dark:text-amber-300">The bank updated this transaction. <button type="button" className="underline" onClick={()=>setDraft(draftFrom(row))}>Reload latest details</button> before confirming.</p>}
    <p className="text-xs opacity-70">Bank description: {row.source_name??row.source_note??'Not provided'}</p>
    <label className="block text-sm font-medium">Transaction name<input className={field+' mt-1'} required maxLength={240} value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/></label>
    <label className="block text-sm font-medium">Category<select className={field+' mt-1'} value={draft.category_id??''} onChange={e=>setDraft({...draft,category_id:e.target.value||null})}><option value="">Choose a category</option>{data.categories.map(c=><option key={c.id} value={c.id}>{c.name} ({c.type})</option>)}</select></label>
    {row.suggested_category_id&&draft.category_id===row.suggested_category_id&&<p className="text-xs opacity-70">Suggested from existing rules or merchant history. Verify before saving.</p>}
    <label className="block text-sm font-medium">Note<textarea className={field+' mt-1'} maxLength={1000} rows={2} value={draft.note} onChange={e=>setDraft({...draft,note:e.target.value})}/></label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.is_transfer} onChange={e=>setDraft({...draft,is_transfer:e.target.checked})}/>Internal transfer or card payoff (exclude from spending)</label>
    <div className="flex flex-wrap gap-2">{!row.pending&&<button type="submit" className={primary} disabled={busy||stale||!draft.name.trim()||(!draft.category_id&&!draft.is_transfer)}>Confirm & save</button>}<button type="button" className={row.pending?primary:secondary} disabled={busy||stale||!draft.name.trim()} onClick={()=>void submit(false)}>Save review draft</button></div>
    {row.pending&&<p className="text-xs opacity-70">Pending charges can change. When it posts, confirm the final amount to add it to your ledger.</p>}
   </form>}
  </li>)}</ul>}
  {data?.truncated&&<p className="text-sm opacity-75">Showing 100 items. Review these to load the next batch.</p>}
  {draft&&!current&&<p className="text-sm text-amber-500">This draft is no longer in the inbox. Refresh to check the ledger.</p>}
  <p className="text-xs opacity-70">Bank updates arrive on Plaid&apos;s schedule; push is best-effort. USD and unspecified-currency ledger totals exclude pending charges and marked transfers.</p>
 </div>;
}
