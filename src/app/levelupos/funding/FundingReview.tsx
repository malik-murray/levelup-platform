'use client';
import {useMemo,useState} from 'react';
import {FUNDING_CATEGORIES,FUNDING_TYPES,fundingState,fundingStateLabel,fundingStale,type FundingOpportunity,type ReviewStatus} from '@/lib/levelupos/funding';
type Filter='active'|'ready'|'verify'|'saved'|'archive';
const tabs:{value:Filter;label:string}[]=[{value:'active',label:'All active'},{value:'ready',label:'Ready to review'},{value:'verify',label:'Needs verification'},{value:'saved',label:'Saved'},{value:'archive',label:'Closed / dismissed'}];
const button='rounded-lg border border-slate-500/50 px-3 py-2 text-sm font-medium disabled:opacity-50 hover:border-amber-400';
export default function FundingReview({initial,total}:{initial:FundingOpportunity[];total:number}) {
    const [rows,setRows]=useState(initial);
    const [filter,setFilter]=useState<Filter>('active');
    const [category,setCategory]=useState('all');
    const [query,setQuery]=useState('');
    const [busy,setBusy]=useState<string|null>(null);
    const [notice,setNotice]=useState('');
    const now=new Date();
    const filtered=useMemo(()=>rows.filter(row=>{
        const state=fundingState(row);
        const active=row.review_status!=='dismissed'&&state!=='closed';
        if(filter==='active'&&!active||filter==='ready'&&(!active||state!=='ready')||filter==='verify'&&(!active||state!=='verify')||filter==='saved'&&row.review_status!=='saved'||filter==='archive'&&row.review_status!=='dismissed'&&state!=='closed')return false;
        return (category==='all'||row.category===category)&&(!query||[row.title,row.sponsor,row.reason].join(' ').toLowerCase().includes(query.toLowerCase()));
    }),[rows,filter,category,query]);
    async function change(row:FundingOpportunity,status:ReviewStatus) {
        setBusy(row.program_key);setNotice('');
        try {
            const response=await fetch('/api/levelupos/funding/review',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({program_key:row.program_key,review_status:status}),cache:'no-store'});
            if(!response.ok)throw new Error('Review could not be saved.');
            setRows(previous=>previous.map(x=>x.program_key===row.program_key?{...x,review_status:status}:x));
            setNotice('Review saved.');
        } catch {setNotice('Unable to save review. Try again.');}
        finally {setBusy(null);}
    }
    return <section aria-label="Funding opportunities" className="space-y-4">
        <div className="flex flex-wrap gap-2">{tabs.map(tab=><button key={tab.value} type="button" aria-pressed={filter===tab.value} className={button+(filter===tab.value?' bg-amber-400 text-slate-950':'')} onClick={()=>setFilter(tab.value)}>{tab.label}</button>)}</div>
        <div className="flex flex-wrap gap-3">
            <label className="flex flex-1 min-w-[180px] flex-col gap-1 text-sm">Search opportunities<input className="rounded-lg border border-slate-500/50 bg-transparent px-3 py-2" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Program, sponsor, or project"/></label>
            <label className="flex flex-col gap-1 text-sm">Project category<select className="rounded-lg border border-slate-500/50 bg-slate-800 px-3 py-2 text-white" value={category} onChange={e=>setCategory(e.target.value)}><option value="all">All categories</option>{Object.entries(FUNDING_CATEGORIES).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
        </div>
        <p role="status" className="text-sm text-slate-400">{notice||filtered.length+' shown · '+rows.length+' loaded'+(total>rows.length?' of '+total:'')}</p>
        {!filtered.length&&<p className="rounded-xl border border-slate-500/30 p-4 text-sm">No opportunities in this view. Missing matches do not imply no funding exists.</p>}
        {filtered.map(row=><article key={row.program_key} className="rounded-2xl border border-slate-500/35 p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div><h3 className="text-lg font-bold">{row.title}</h3><p className="text-sm text-slate-400">{row.sponsor} · {FUNDING_CATEGORIES[row.category]}</p></div>
                <span className="rounded-full border border-amber-500/40 px-3 py-1 text-sm font-semibold">{row.fit_score}/100 fit</span>
            </div>
            <div className="mt-3 flex flex-wrap gap-2 text-xs"><span className="rounded-full bg-amber-500/15 px-3 py-1 font-semibold">{fundingStateLabel(row,now)}</span><span className="rounded-full bg-slate-500/15 px-3 py-1">{FUNDING_TYPES[row.funding_type]}</span><span className="rounded-full bg-slate-500/15 px-3 py-1">Intake: {row.availability}</span>{row.review_status==='saved'&&<span className="rounded-full bg-emerald-500/15 px-3 py-1">Saved</span>}</div>
            <p className="mt-3 text-base font-semibold">{row.award_description||'Award amount not verified'}</p>
            <p className="mt-1 text-sm">Deadline: {row.deadline??'No fixed date verified'} · Checked {new Date(row.checked_at).toLocaleDateString('en-US',{timeZone:'America/New_York'})}{fundingStale(row,now)?' · Stale source':''}</p>
<details className="my-3"><summary className="cursor-pointer py-2 text-sm font-semibold">Fit, requirements & next step</summary>
            <p className="mt-3 text-sm"><strong>Why it fits:</strong> {row.reason}</p>
            <p className="mt-2 text-sm"><strong>Requirements:</strong> {row.requirements}</p>
            {row.blockers&&<p className="mt-2 rounded-lg border border-amber-500/35 bg-amber-500/5 p-3 text-sm"><strong>Verify before applying:</strong> {row.blockers}</p>}
            <p className="mt-2 text-sm"><strong>Next step:</strong> {row.next_step}</p>
</details>
            <div className="mt-4 flex flex-wrap gap-2">
                <a href={row.source_url} target="_blank" rel="noopener noreferrer" className="rounded-lg bg-amber-400 px-3 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-300">Official program ↗</a>
                <button type="button" className={button} disabled={busy!==null} onClick={()=>void change(row,row.review_status==='saved'?'new':'saved')}>{row.review_status==='saved'?'Unsave':'Save for review'}</button>
                <button type="button" className={button} disabled={busy!==null} onClick={()=>void change(row,row.review_status==='dismissed'?'new':'dismissed')}>{row.review_status==='dismissed'?'Restore':'Dismiss'}</button>
            </div>
        </article>)}
        <p className="text-xs text-slate-400">Fit is a relevance score, not a probability of award. Recheck sponsor terms and eligibility. Saving does not apply or commit any funds.</p>
    </section>;
}

