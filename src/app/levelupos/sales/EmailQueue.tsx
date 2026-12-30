'use client';

import EmailPreview from './EmailPreview';
import { useRef, useState } from 'react';
import { canApprove, knownContact, validContact, type Action, type ContactOption, type Draft, type Prospect } from '@/lib/levelupos/sales';
import { reviewerPassed } from '@/lib/levelupos/sales-email-review';
import { outcomeEmailDraft } from '@/lib/levelupos/sales-email';

const sender = 'malik@levelupsolutions1.com';
const base = '/api/levelupos/sales';
const button = 'min-h-11 rounded-lg border border-slate-500/50 px-3 py-2 text-sm font-semibold hover:border-amber-500 disabled:opacity-40';
const primary = button + ' bg-amber-400 text-slate-950';
const field = 'block w-full min-w-0 rounded-lg border border-slate-500/50 bg-transparent p-2 text-base';
const address = (s: string) => s.trim().toLowerCase();
const key = (p: Prospect) => p.id + ':' + p.version;

function compose(p: Prospect, destination: string): Draft {
  return outcomeEmailDraft(p, destination, sender);
}

function existing(p: Prospect): Draft {
  if (p.draft.channel === 'email') return {...p.draft, destination: knownContact(p,'email')};
  const destination = knownContact(p,'email');
  return p.suggestions.email_body ? {channel:'email', destination, subject:p.suggestions.email_subject, body:p.suggestions.email_body} : compose(p,destination);
}

async function post<T>(url:string, body:object, method='POST'):Promise<T> {
  const res = await fetch(url,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const data = await res.json();
  if (!res.ok) throw Error(data.error || 'Request failed');
  return data;
}

type Props = {
  leads: Prospect[]; busy:boolean; setBusy:(v:boolean)=>void; connected?:string;
  replaceLead:(lead:Prospect)=>void; refresh:()=>Promise<void>; total:number; onShared?:(source:{title:string;body:string})=>void;
};
export default function EmailQueue({leads,busy,setBusy,connected,replaceLead,refresh,total,onShared}:Props) {
  const [edits,setEdits] = useState<Record<string,Draft>>({});
  const [footer,setFooter] = useState('');
  const [matches,setMatches] = useState<Record<string,ContactOption[]>>({});
  const [selected,setSelected] = useState<string[]>([]);
  const [report,setReport] = useState<string[]>([]);
  const [progress,setProgress] = useState('');
  const [confirm,setConfirm] = useState('');
  const lock = useRef(false);
  const stop = useRef(false);
  const used = new Set([sender,...leads.flatMap(p=>p.touches.map(t=>address(t.destination)))]);
  for (const p of leads) if(p.stage !== 'new') used.add(address(knownContact(p,'email')));
  const candidates = leads.filter(p=>p.stage==='new' && !p.touches.length && !p.replied_at && (!p.approved_at || p.draft.channel==='email'))
    .map(p=>{
      const id=key(p), draft=edits[id] || existing(p);
      const ready=!!p.approved_at && !edits[id] && draft.destination===p.draft.destination;
      const reason=draft.subject.length>200 || draft.body.length>5000 || !canApprove({...p,draft}) ? 'Check address, subject and message' :
        used.has(address(draft.destination)) ? 'Already used or excluded' : '';
      return {p,id,draft,ready,reason};
    });
  // Keep an address editable if it is temporarily invalid while typing.
  const rows=candidates.filter(r=>validContact('email',existing(r.p).destination) || validContact('email',r.draft.destination) || !!matches[r.id]?.length && !!edits[r.id]);
  // Rank a copy so the underlying CRM order stays intact.
  const byFit = (a: Prospect, b: Prospect) =>
    (b.research_evidence?.score ?? 0) - (a.research_evidence?.score ?? 0) ||
    (b.research_evidence?.job?.posted_date ?? '').localeCompare(a.research_evidence?.job?.posted_date ?? '');
  rows.sort((a,b)=>byFit(a.p,b.p));
  const eligible=rows.filter(r=>!r.reason && (r.ready || reviewerPassed(r.p.suggestions.email_review,r.draft)));
  const highFit=eligible.filter(r=>(r.p.research_evidence?.score ?? 0)>=8);
  const chosen=eligible.filter(r=>selected.includes(r.id));
  const pending=chosen.filter(r=>!r.ready);
  const approved=chosen.filter(r=>r.ready);
  const missing=candidates.filter(r=>!rows.includes(r) && !r.p.approved_at);
  const [lookupReport,setLookupReport]=useState<Record<string,string>>({});
  const duplicate=new Set(chosen.map(r=>address(r.draft.destination))).size!==chosen.length;
  const signature=JSON.stringify(approved.map(r=>[r.id,r.draft]));
  const allowed=connected===sender && approved.length>0 && approved.length<=20 && !pending.length && !duplicate;
  function edit(id:string,draft:Draft){
    setEdits(prev=>({...prev,[id]:draft}));
    setConfirm('');
  }
  async function requestReviews(){
    if(lock.current || busy)return;
    const batch=candidates.filter(({p})=>!p.approved_at && p.stage==='new' && !p.touches.length && !p.replied_at);
    lock.current=true;setBusy(true);setConfirm('');setSelected([]);setReport([]);stop.current=false;
    try{
      let count=0;
      for(const {p,draft} of batch){
        if(stop.current)break;
        setProgress('Review · '+(++count)+'/'+batch.length);
        if(reviewerPassed(p.suggestions.email_review,draft))continue;
        try{
          const {lead}=await post<{lead:Prospect}>(base,{id:p.id,version:p.version,action:{kind:'queue_email_review',draft}},'PATCH');
          replaceLead(lead);
          setEdits(old=>({...old,[key(lead)]:draft}));
          setReport(old=>[...old,p.title+' — '+(lead.suggestions.email_review?.status==='needs_attention'?'Needs attention':'Queued for semantic review')]);
        }catch(err){setReport(old=>[...old,p.title+' — '+(err instanceof Error?err.message:'Review request failed')]);}
      }
    }finally{setProgress('');setBusy(false);lock.current=false;}
  }
  async function run(mode:'find'|'approve'|'send'){
    if(lock.current || busy || (mode!=='find' && chosen.length>20) || (mode==='send' && (!allowed || confirm!==signature)))return;
    lock.current=true; stop.current=false; setBusy(true); setConfirm(''); setReport([]);
    const batch=mode==='find'?missing:mode==='approve'?pending:approved;
    const keep=approved.map(r=>r.id);
    let count=0;
    try{
      for(const {p,id,draft} of batch){
        if(stop.current)break;
        setProgress(mode+' · '+(++count)+'/'+batch.length+' · '+p.title);
        const log=(msg:string)=>setReport(prev=>[...prev,p.title+' — '+msg]);
        try{
          if(mode==='find'){
            const found=await post<{email:ContactOption[];checked:number;failed:number}>(base+'/contacts?id='+encodeURIComponent(p.id),{});
            const options=found.email.filter(o=>validContact('email',o.destination));
            setMatches(prev=>({...prev,[id]:options}));
            if(options.length===1)edit(id,{...draft,destination:options[0].destination});
            const summary=options.length===1?'Moved to email queue':options.length?'Choose a published address':
              !found.checked?'Website unavailable or no research source':'No suitable email on checked pages';
            setLookupReport(prev=>({...prev,[id]:summary+' · '+found.checked+' pages checked · '+found.failed+' failed'}));
          }else if(mode==='approve'){
            const patch=async (version:number,action:Action)=>{
              const {lead}=await post<{lead:Prospect}>(base,{id:p.id,version,action},'PATCH');
              replaceLead(lead); return lead;
            };
            const saved=await patch(p.version,{kind:'save_draft',draft});
            if(['destination','subject','body','channel'].some(k=>saved.draft[k as keyof Draft]!==draft[k as keyof Draft].trim()))throw Error('Review the saved changes before approval.');
            const result=await patch(saved.version,{kind:'approve'});
            keep.push(key(result)); log('Approved · nothing sent');
          }else{
            const result=await post<{recorded:boolean}>('/api/levelupos/gmail',{kind:'send',confirm:true,id:p.id,version:p.version,expectedSender:sender});
            if(!result.recorded)throw Error('Gmail accepted the email. Check CRM before continuing.');
            log('Accepted by Gmail · recorded');
          }
        }catch(err){
          if(mode==='find'){setLookupReport(prev=>({...prev,[id]:'Lookup failed. Try again later.'}));continue;}
          log(err instanceof Error?err.message:'Request failed');
          if(mode==='send'){setReport(prev=>[...prev,'Stopped. Check Gmail Sent and CRM before retrying.']);break;}
        }
      }
      if(mode==='approve')setSelected(keep);
      if(mode==='send'){setSelected([]);await refresh();}
    }finally{setProgress('');setBusy(false);lock.current=false;}
  }
  return <>
  <details className="my-4 rounded-2xl border border-slate-500/40 p-4">
    <summary className="cursor-pointer font-semibold">Email queue · {eligible.length} eligible</summary>
    <p className="my-3 text-sm">First outreach · {highFit.length} scored 8+ · {chosen.length}/20 selected · 100 attempts per rolling 24 hours. {total>leads.length && 'Load more in Pipeline to include older prospects.'} Other approved channels are preserved.</p>
    <fieldset disabled={busy} className="min-w-0 space-y-3">
      <div className="flex flex-wrap gap-2">

        <button className={primary} onClick={()=>void requestReviews()}>Review Emails</button>
        <button className={button} onClick={()=>{
          for(const r of rows)if(!r.p.approved_at && r.draft.subject===existing(r.p).subject && r.draft.body===existing(r.p).body)edit(r.id,compose(r.p,r.draft.destination));
          setSelected([]);
        }}>Generate all drafts</button>
        <button className={button} onClick={()=>{setSelected(eligible.slice(0,20).map(r=>r.id));setConfirm('');}}>Select top {Math.min(20,eligible.length)}</button>
        <button className={button} onClick={()=>{setSelected([]);setConfirm('');}}>Clear selection</button>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-1 text-sm">Business mailing address
          <input className={field} value={footer} onChange={e=>setFooter(e.target.value)}/>
        </label>
        <button className={button} disabled={!footer.trim()} onClick={()=>{
          for(const r of rows)if(!r.p.approved_at && !r.draft.body.includes(footer.trim()))
            edit(r.id,{...r.draft,body:r.draft.body+'\n'+footer.trim()});
        }}>Add to unapproved drafts</button>
      </div>
      <p className="text-xs">Generation previews new copy for untouched, unapproved rows. Review names, sources and your mailing address before approval. Approval saves over the current outreach draft.</p>
      <div className="max-h-[55vh] space-y-2 overflow-auto">
        {rows.map(({p,id,draft,ready,reason})=><div key={id} className="rounded-xl border border-slate-500/30 p-3 text-sm [overflow-wrap:anywhere]">
          <label className="flex min-h-11 items-center gap-3 font-semibold">
            <input className="size-5 shrink-0" type="checkbox" disabled={!!reason} checked={selected.includes(id)}
              onChange={e=>{setSelected(e.target.checked?[...selected,id]:selected.filter(x=>x!==id));setConfirm('');}}/>
            {p.title} {p.research_evidence && <span className="text-xs font-normal">{p.research_evidence.score}/10 · {p.research_evidence.opportunity ? 'Opportunity v2' : 'Hiring v1'} · {p.research_evidence.job?.title}</span>}
          </label>
          <details><summary className="cursor-pointer py-2">{draft.destination || 'Missing email'} · {reason || (ready?'Approved':'Review draft')}</summary>
            {!p.approved_at && <p className="my-2 text-sm" aria-live="polite">{reviewerPassed(p.suggestions.email_review,draft)?'AI reviewed · ready for your approval':p.suggestions.email_review?.status==='pending'?'Semantic review pending':p.suggestions.email_review?.status==='needs_attention'?'Review needs attention':'Awaiting review'}{p.suggestions.email_review?.requestedAt && ' · '+new Date(p.suggestions.email_review.requestedAt).toLocaleString()}</p>}
            <div className="space-y-2">
              {p.research_evidence?.alternatives?.email?.destination === draft.destination &&
                p.research_evidence.alternatives.email.source.startsWith('https://') &&
                <a className="underline" target="_blank" rel="noreferrer" href={p.research_evidence.alternatives.email.source}>Published email source</a>}
              {matches[id]?.map(o=><div key={o.destination}><button className={button+' break-all'} onClick={()=>edit(id,{...draft,destination:o.destination})}>{o.destination}</button>
                {o.source.startsWith('https://') && <a className="ml-2 underline" target="_blank" rel="noreferrer" href={o.source}>Source</a>}</div>)}
              {(['destination','subject','body'] as const).map(k=><label className="block" key={k}>{k==='destination'?'Email':k==='subject'?'Subject':'Message'}
                {k==='body'?<textarea className={field} rows={10} value={draft.body} onChange={e=>edit(id,{...draft,body:e.target.value})}/>:
                  <input className={field} value={draft[k]} onChange={e=>edit(id,{...draft,[k]:e.target.value})}/>}
              </label>)}
              {p.suggestions?.email_template_review_required&&<p className="text-sm text-amber-700 dark:text-amber-300">Shared paragraphs need individual review before approval.</p>}
              <EmailPreview body={draft.body} />
              {onShared&&<button className={button} type="button" onClick={()=>onShared({title:p.title,body:draft.body})}>Use shared paragraphs</button>}
              {!p.approved_at&&edits[id]&&<button className={button} type="button" onClick={async()=>{
                if(lock.current||busy)return;lock.current=true;setBusy(true);
                try{const {lead}=await post<{lead:Prospect}>(base,{id:p.id,version:p.version,action:{kind:'save_draft',draft}},'PATCH');replaceLead(lead);setReport(old=>[...old,'Saved '+p.title+' · nothing approved or sent']);}
                catch(e){setReport(old=>[...old,e instanceof Error?e.message:'Save failed']);}
                finally{lock.current=false;setBusy(false);}
              }}>Save draft</button>}
              <button className={button} onClick={()=>edit(id,compose(p,draft.destination))}>Rewrite draft</button>
            </div>
          </details>
        </div>)}
      </div>
      {duplicate && <p>Choose only one prospect per email address.</p>}
      {connected!==sender && <p>Connect {sender} before sending.</p>}
      {chosen.length>20 && <p>Select up to 20. Earlier attempts count toward the rolling 24-hour limit.</p>}
      <div className="flex flex-wrap gap-2">
        <button className={button} disabled={!pending.length || duplicate || chosen.length>20} onClick={()=>run('approve')}>Approve selected ({pending.length})</button>
        <button className={primary} disabled={!allowed} onClick={()=>setConfirm(signature)}>Send approved emails ({approved.length})</button>
      </div>
      {allowed && confirm===signature && <div className="space-y-3 rounded-xl border border-amber-500 p-3 [overflow-wrap:anywhere]">
        <strong>Send {approved.length} individual emails from {sender}?</strong>
        {approved.map(r=><details key={r.id}><summary className="cursor-pointer">{r.draft.destination} · {r.draft.subject}</summary><EmailPreview body={r.draft.body} fallback /></details>)}
        <p>Keep this page open until processing finishes. Up to 20 per batch and 100 attempts per rolling 24 hours.</p>
        <button className={primary} onClick={()=>run('send')}>Confirm &amp; send</button> <button className={button} onClick={()=>setConfirm('')}>Cancel</button>
      </div>}
    </fieldset>
    {progress && !progress.startsWith("find") && <div role="status">{progress} <button className={button} onClick={()=>{stop.current=true;}}>Stop after current</button></div>}
    <ul aria-live="polite" className="mt-2 max-h-48 overflow-auto text-sm">{report.map((line,i)=><li key={i}>{line}</li>)}</ul>
  </details>
  {missing.length>0 && <details className="my-3 rounded-xl border border-slate-500/30 p-3 text-sm">
    <summary className="cursor-pointer font-medium">Contact research · {missing.length} without email</summary>
    <p className="my-2">These prospects stay in Pipeline for phone or LinkedIn outreach. Review published addresses before sending.</p>
    <button className={button} disabled={busy} onClick={()=>run('find')}>Find missing emails</button>
    {progress.startsWith('find') && <div role="status">{progress} <button className={button} onClick={()=>{stop.current=true;}}>Stop after current</button></div>}
    {missing.map(({p,id,draft})=><div className="mt-3 border-t border-slate-500/20 py-2 [overflow-wrap:anywhere]" key={id}>
      <strong>{p.title}</strong>
      <p>{lookupReport[id]}</p>
      {matches[id]?.map(o=><div key={o.destination}>
        <button disabled={busy} className={button+' break-all'} onClick={()=>edit(id,{...draft,destination:o.destination})}>{o.destination}</button>
        {o.source.startsWith('https://') && <a href={o.source} target="_blank" rel="noreferrer" className="ml-2 underline">Source</a>}
      </div>)}
    </div>)}
  </details>}
  </>;
}
