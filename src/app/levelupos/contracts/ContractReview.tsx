'use client';
import {useState} from 'react';
import {CONTRACT_CATEGORIES,CONTRACT_JURISDICTIONS,NOTICE_TYPES,contractState,contractStateLabel,contractStale,type ContractOpportunity,type ReviewStatus} from '@/lib/levelupos/contracts';
type Filter='active'|'verify'|'research'|'saved'|'archive';
const tabs:{value:Filter;label:string}[]=[{value:'active',label:'All active'},{value:'verify',label:'Needs review'},{value:'research',label:'Research only'},{value:'saved',label:'Saved'},{value:'archive',label:'Closed / dismissed'}];
const button='rounded-lg border border-slate-500/50 px-3 py-2 text-sm font-medium disabled:opacity-50 hover:border-amber-400';
export default function ContractReview({initial,total}:{initial:ContractOpportunity[];total:number}){
 const [rows,setRows]=useState(initial),[filter,setFilter]=useState<Filter>('active'),[jurisdiction,setJurisdiction]=useState('all'),[category,setCategory]=useState('all'),[query,setQuery]=useState(''),[busy,setBusy]=useState<string|null>(null),[notice,setNotice]=useState('');
 const now=new Date();
 const filtered=rows.filter(row=>{const state=contractState(row,now),active=row.review_status!=='dismissed'&&state!=='closed';
 if(filter==='active'&&!active||filter==='verify'&&(!active||state!=='verify')||filter==='research'&&(!active||state!=='research')||filter==='saved'&&row.review_status!=='saved'||filter==='archive'&&row.review_status!=='dismissed'&&state!=='closed')return false;
 return (jurisdiction==='all'||jurisdiction===row.jurisdiction)&&(category==='all'||category===row.category)&&(!query||[row.title,row.buyer,row.notice_id,row.reason].join(' ').toLowerCase().includes(query.toLowerCase()));
 }).sort((a,b)=>Number(contractState(a,now)==='research')-Number(contractState(b,now)==='research')||b.fit_score-a.fit_score);
 async function change(row:ContractOpportunity,status:ReviewStatus){setBusy(row.contract_key);setNotice('');
 try{const response=await fetch('/api/levelupos/contracts/review',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({contract_key:row.contract_key,review_status:status}),cache:'no-store'});if(!response.ok)throw new Error('Unable to save.');
 setRows(previous=>previous.map(x=>x.contract_key===row.contract_key?{...x,review_status:status}:x));setNotice('Review saved.');}catch{setNotice('Unable to save review. Try again.');}finally{setBusy(null);}}
 return <section aria-label="Contract opportunities" className="space-y-4">
 <div className="flex flex-wrap gap-2">{tabs.map(tab=><button key={tab.value} type="button" aria-pressed={filter===tab.value} className={button+(filter===tab.value?' bg-amber-400 text-slate-950':'')} onClick={()=>setFilter(tab.value)}>{tab.label}</button>)}</div>
 <div className="flex flex-wrap gap-3">
 <label className="flex flex-1 min-w-[180px] flex-col gap-1 text-sm">Search notices<input className="rounded-lg border border-slate-500/50 bg-transparent px-3 py-2" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Title, buyer or notice number"/></label>
 <label className="flex flex-col gap-1 text-sm">Jurisdiction<select className="rounded-lg border border-slate-500/50 bg-slate-800 px-3 py-2 text-white" value={jurisdiction} onChange={e=>setJurisdiction(e.target.value)}><option value="all">All jurisdictions</option>{Object.entries(CONTRACT_JURISDICTIONS).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
 <label className="flex flex-col gap-1 text-sm">Service category<select className="rounded-lg border border-slate-500/50 bg-slate-800 px-3 py-2 text-white" value={category} onChange={e=>setCategory(e.target.value)}><option value="all">All categories</option>{Object.entries(CONTRACT_CATEGORIES).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
 </div><p role="status" className="text-sm text-slate-400">{notice||filtered.length+' shown · '+rows.length+' loaded'+(total>rows.length?' of '+total:'')}</p>
 {!filtered.length&&<p className="rounded-xl border border-slate-500/30 p-4 text-sm">No notices in this view. Incomplete coverage does not mean no contracts exist.</p>}
 {filtered.map(row=><article key={row.contract_key} className="rounded-2xl border border-slate-500/35 p-4 sm:p-5">
 <div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="text-lg font-bold">{row.title}</h3><p className="text-sm text-slate-400">{row.buyer} · {row.notice_id} · {CONTRACT_CATEGORIES[row.category]}</p></div><span className="rounded-full border border-amber-500/40 px-3 py-1 text-sm font-semibold">{row.fit_score}/100 fit</span></div>
 <div className="mt-3 flex flex-wrap gap-2 text-xs"><span className="rounded-full bg-amber-500/15 px-3 py-1 font-semibold">{contractStateLabel(row,now)}</span><span className="rounded-full bg-slate-500/15 px-3 py-1">{NOTICE_TYPES[row.notice_type]} · {row.availability}</span><span className="rounded-full bg-slate-500/15 px-3 py-1">{row.source_status==='documents_checked'?'Solicitation reviewed':'Official listing checked · package pending'}</span>{row.review_status==='saved'&&<span className="rounded-full bg-emerald-500/15 px-3 py-1">Saved</span>}</div>
 <p className="mt-3 text-base font-semibold">{row.published_value}</p>
 <p className="mt-1 text-sm">Deadline: {row.deadline??'Not verified'} · {row.deadline_details} · Checked {new Date(row.checked_at).toLocaleDateString('en-US',{timeZone:'America/New_York'})}{contractStale(row,now)?' · Stale source':''}</p>
<details className="my-3"><summary className="cursor-pointer py-2 text-sm font-semibold">Fit, requirements & next step</summary> <p className="mt-3 text-sm"><strong>Why it fits:</strong> {row.reason}</p><p className="mt-2 text-sm"><strong>Requirements:</strong> {row.requirements}</p><p className="mt-2 rounded-lg border border-amber-500/35 bg-amber-500/5 p-3 text-sm"><strong>Verify before pursuit:</strong> {row.blockers}</p><p className="mt-2 text-sm"><strong>Next step:</strong> {row.next_step}</p></details>
 <div className="mt-4 flex flex-wrap gap-2"><a href={row.source_url} target="_blank" rel="noopener noreferrer" className="rounded-lg bg-amber-400 px-3 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-300">Official source ↗</a><button type="button" className={button} disabled={busy!==null} onClick={()=>void change(row,row.review_status==='saved'?'new':'saved')}>{row.review_status==='saved'?'Unsave':'Save for review'}</button><button type="button" className={button} disabled={busy!==null} onClick={()=>void change(row,row.review_status==='dismissed'?'new':'dismissed')}>{row.review_status==='dismissed'?'Restore':'Dismiss'}</button></div>
 </article>)}
 <p className="text-xs text-slate-400">Fit is relevance, not win probability. Values reflect only published, verified figures; ceiling does not equal revenue or profit. All candidate bids require ethics and eligibility review.</p></section>;
}

