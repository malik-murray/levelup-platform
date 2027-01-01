'use client';

import EmailPreview from './EmailPreview';
import { QueueStatuses, OutreachHistory, historyRows, type QueueStatus } from './OutreachQueueUI';
import { useRef, useState } from 'react';
import { canApprove, knownContact, validContact, type Action, type ContactOption, type Draft, type Prospect } from '@/lib/levelupos/sales';
import { eligibleForEmailReview, reviewerPassed, sameEmail } from '@/lib/levelupos/sales-email-review';
import { outcomeEmailDraft } from '@/lib/levelupos/sales-email';
import { countReadyReserves, reserveLabel } from '@/lib/levelupos/sales-queue';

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
  const [tab,setTab] = useState<QueueStatus>('review');
  const [edits,setEdits] = useState<Record<string,Draft>>({});
  const [footer,setFooter] = useState('');
  const [matches,setMatches] = useState<Record<string,ContactOption[]>>({});
  const [selected,setSelected] = useState<string[]>([]);
  const [report,setReport] = useState<string[]>([]);
  const [rowErrors,setRowErrors]=useState<Record<string,string>>({});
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
  const rows=candidates.filter(r=>!!r.p.approved_at || validContact('email',existing(r.p).destination) || validContact('email',r.draft.destination) || !!matches[r.id]?.length && !!edits[r.id]);
  // Rank a copy so the underlying CRM order stays intact.
  const byFit = (a: Prospect, b: Prospect) =>
    (b.research_evidence?.score ?? 0) - (a.research_evidence?.score ?? 0) ||
    (b.research_evidence?.job?.posted_date ?? '').localeCompare(a.research_evidence?.job?.posted_date ?? '');
  rows.sort((a,b)=>byFit(a.p,b.p));
  const review=rows.filter(r=>!r.p.approved_at);
  const approvedRows=rows.filter(r=>!!r.p.approved_at);
  const currentRows=tab==='review'?review:tab==='approved'?approvedRows:[];
  const eligible=currentRows.filter(r=>!r.reason && (tab==='approved'?r.ready:reviewerPassed(r.p.suggestions?.email_review,r.draft)));
  const highFit=review.filter(r=>!r.reason && (r.p.research_evidence?.score ?? 0)>=8);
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
  async function run(mode:'find'|'approve'|'send', single?:typeof rows[number]){
    if(lock.current || busy || (single ? mode!=='approve' || single.ready || !!single.reason || !reviewerPassed(single.p.suggestions?.email_review,single.draft) : mode!=='find' && chosen.length>20) || (mode==='send' && (!allowed || confirm!==signature)))return;
    lock.current=true; stop.current=false; setBusy(true); setConfirm(''); setReport([]);
    const batch=mode==='find'?missing:mode==='approve'?(single?[single]:pending):approved;
    let count=0;
    try{
      for(const {p,id,draft} of batch){
        if(stop.current)break;
        setRowErrors(old=>({...old,[p.id]:''}));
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
            if(!result.approved_at)throw Error('Approval was not confirmed. Refresh to check.');
            log('Approved · nothing sent');
          }else{
            const result=await post<{recorded:boolean}>('/api/levelupos/gmail',{kind:'send',confirm:true,id:p.id,version:p.version,expectedSender:sender});
            if(!result.recorded)throw Error('Gmail accepted the email. Check CRM before continuing.');
            log('Accepted by Gmail · recorded');
          }
        }catch(err){
          if(mode==='find'){setLookupReport(prev=>({...prev,[id]:'Lookup failed. Try again later.'}));continue;}
          const message=err instanceof Error?err.message:'Request failed';
          setRowErrors(old=>({...old,[p.id]:message}));
          log(message);
          if(mode==='send'){setReport(prev=>[...prev,'Stopped. Check Gmail Sent and CRM before retrying.']);break;}
        }
      }
      if(mode==='approve')setSelected(old=>old.filter(id=>!batch.some(r=>r.id===id)));
      if(mode==='send'){setSelected([]);await refresh();}
    }finally{setProgress('');setBusy(false);lock.current=false;}
  }
  async function requestReviews(){
    if(lock.current || busy)return;
    lock.current=true; stop.current=false; setBusy(true); setConfirm(''); setReport([]); setSelected([]);
    try{
      // Scan a stable snapshot before any writes; each PATCH also checks the record version.
      const all=new Map<string,Prospect>();
      let expected=total;
      if(total===leads.length){for(const p of leads)all.set(p.id,p);}
      else {
        for(let page=0;page<=10000;page++){
          if(stop.current)return;
          setProgress('Loading email drafts · page '+(page+1));
          const res=await fetch(base+'?page='+page,{cache:'no-store'});
          if(!res.ok)throw Error('Could not load all prospects; no review requests changed.');
          const data=await res.json() as {leads:Prospect[];total:number;pageSize:number};
          if(page===0)expected=data.total;
          if(data.total!==expected || !data.pageSize || !Array.isArray(data.leads))throw Error('Prospect list changed; refresh and retry.');
          for(const p of data.leads)all.set(p.id,p);
          if((page+1)*data.pageSize>=expected)break;
          if(!data.leads.length)throw Error('Incomplete prospect list; refresh and retry.');
        }
        if(all.size!==expected)throw Error('Incomplete prospect list; refresh and retry.');
      }
      const queue=[...all.values()].filter(eligibleForEmailReview);
      const contacted=new Set([...all.values()].flatMap(p=>p.touches.map(t=>address(t.destination))));
      for(const p of all.values())if(p.stage!=='new')contacted.add(address(knownContact(p,'email')));
      let queued=0,blocked=0,skipped=0,failed=0;
      for(const [index,p] of queue.entries()){
        if(stop.current)break;
        const draft=edits[key(p)]||existing(p);
        if(!validContact('email',draft.destination)||contacted.has(address(draft.destination))||address(draft.destination)===sender){blocked++;continue;}
        if(reviewerPassed(p.suggestions?.email_review,draft)){skipped++;continue;}
        const prior=p.suggestions?.email_review;
        if(prior?.status==='pending' && sameEmail(prior.original,draft)){skipped++;continue;}
        setProgress('Review requests · '+(index+1)+'/'+queue.length+' · '+p.title);
        try{
          const {lead}=await post<{lead:Prospect}>(base,{id:p.id,version:p.version,action:{kind:'queue_email_review',draft}},'PATCH');
          replaceLead(lead);
          if(lead.suggestions?.email_review?.status==='needs_attention')blocked++;else queued++;
        }catch(e){failed++;setReport(old=>[...old,p.title+' — '+(e instanceof Error?e.message:'Review request failed')]);}
      }
      setReport(old=>[...old,queued+' queued · '+blocked+' need attention or email · '+skipped+' already queued/reviewed · '+failed+' failed'+(stop.current?' · stopped early':'')+'. Nothing approved or sent.']);
      await refresh();
    }catch(e){setReport(old=>[...old,e instanceof Error?e.message:'Unable to queue reviews']);}
    finally{setProgress('');setBusy(false);lock.current=false;}
  }
  const changeTab=(next:QueueStatus)=>{setTab(next);setSelected([]);setConfirm('');};
  const counts={review:review.length,approved:approvedRows.length,missing:missing.length,sent:historyRows(leads,'email',false).length,replied:historyRows(leads,'email',true).length};
  const batchControls=<div className="flex flex-wrap items-center gap-2">
    <span className="mr-auto text-sm tabular-nums">{chosen.length}/20 selected</span>
    <button className={button} disabled={!eligible.length} onClick={()=>{setSelected(eligible.slice(0,20).map(r=>r.id));setConfirm('');}}>Select top {Math.min(20,eligible.length)}</button>
    <button className={button} disabled={!chosen.length} onClick={()=>{setSelected([]);setConfirm('');}}>Clear selection</button>
    {tab==='review'&&<button className={primary} disabled={!pending.length || duplicate || chosen.length>20} onClick={()=>run('approve')}>Approve selected ({pending.length})</button>}
    {tab==='approved'&&<button className={primary} disabled={!allowed} onClick={()=>{setConfirm(signature);requestAnimationFrame(()=>document.getElementById('email-send-confirm')?.scrollIntoView({block:'start',behavior:'smooth'}));}}>Send approved emails ({approved.length})</button>}
  </div>;
  return <section className="min-w-0 space-y-4" aria-label="Email queue">
    <div className="flex flex-wrap items-end justify-between gap-2">
      <div><h2 className="text-xl font-bold">Email queue</h2><p className="mt-1 text-sm opacity-75">{highFit.length} high-fit drafts · {total>leads.length?'Loaded '+leads.length+'/'+total:'First outreach'} · {reserveLabel('email', countReadyReserves(leads).email)}</p></div>
      <button className={primary} disabled={busy} onClick={()=>void requestReviews()}>Review Emails</button>
    </div>
    <QueueStatuses active={tab} counts={counts} missingLabel="Missing email" onChange={changeTab} busy={busy}/>
    {progress && <div role="status">{progress} <button className={button} onClick={()=>{stop.current=true;}}>Stop after current</button></div>}
    {report.length>0&&<div role="status" className="rounded-lg border border-slate-500/30 p-3 text-sm">{report.map((line,i)=><p key={i}>{line}</p>)}</div>}
    {(tab==='sent'||tab==='replied')&&<OutreachHistory leads={leads} channel="email" replied={tab==='replied'}/>}
    {(tab==='review'||tab==='approved')&&<fieldset disabled={busy} className="min-w-0 space-y-3">
      {tab==='review'&&<details className="rounded-xl border border-slate-500/30 p-3">
        <summary className="min-h-11 cursor-pointer py-2 font-semibold">Draft tools</summary>
        <div className="flex flex-wrap gap-2">

        <button className={button} onClick={()=>{
          for(const r of rows)if(!r.p.approved_at && r.draft.subject===existing(r.p).subject && r.draft.body===existing(r.p).body)edit(r.id,compose(r.p,r.draft.destination));
          setSelected([]);
        }}>Generate all drafts</button>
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
      <p className="mt-2 text-xs">Only unapproved first-outreach drafts change. Review each draft before approval.</p>
      </details>}
      {batchControls}
      {!currentRows.length&&<p className="rounded-xl border border-slate-500/30 p-5 text-center text-sm">{tab==='review'?'No drafts awaiting review.':'No approved emails ready to send.'}</p>}
      <div className="space-y-3">
        {currentRows.map((r)=>{const {p,id,draft,ready,reason}=r;return <article key={id} className="min-w-0 rounded-xl border border-slate-500/30 p-3 text-sm [overflow-wrap:anywhere]">
          <details>
          <summary className="min-h-11 cursor-pointer py-2">
            <span className="font-semibold">{p.title}</span> {p.research_evidence&&<span className="ml-1 text-xs opacity-75">{p.research_evidence.score}/10</span>}
            <span className="mt-1 block text-sm font-medium">{draft.subject || 'No subject'}</span>
            <span className="mt-1 block text-xs opacity-75">{draft.destination || 'Missing email'} · {reason || (ready?'Approved':reviewerPassed(p.suggestions?.email_review,draft)?'Ready for your review':p.suggestions?.email_review?.status==='pending'?'Review queued':p.suggestions?.email_review?.status==='needs_attention'?'Needs attention':'Awaiting agent review')}</span>
          </summary>
            <div className="space-y-2">
              <EmailPreview body={draft.body} fallback />
              {!p.approved_at&&p.suggestions?.email_review&&<div className="text-xs space-y-1"><p>{p.suggestions.email_review.semantic?.rationale}</p>{p.suggestions.email_review.checks?.map(c=><p key={c.code}>{c.message}</p>)}</div>}
              {!p.approved_at&&<details className="rounded-lg border border-slate-500/30 p-2">
                <summary className="min-h-11 cursor-pointer py-2 font-semibold">Edit draft</summary>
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
              {onShared&&!p.approved_at&&<button className={button} type="button" onClick={()=>onShared({title:p.title,body:draft.body})}>Use shared paragraphs</button>}
              {!p.approved_at&&edits[id]&&<button className={button} type="button" onClick={async()=>{
                if(lock.current||busy)return;lock.current=true;setBusy(true);
                try{const {lead}=await post<{lead:Prospect}>(base,{id:p.id,version:p.version,action:{kind:'save_draft',draft}},'PATCH');replaceLead(lead);setReport(old=>[...old,'Saved '+p.title+' · nothing approved or sent']);}
                catch(e){setReport(old=>[...old,e instanceof Error?e.message:'Save failed']);}
                finally{lock.current=false;setBusy(false);}
              }}>Save draft</button>}
              <button className={button} onClick={()=>edit(id,compose(p,draft.destination))}>Rewrite draft</button>
              </details>}
              {rowErrors[p.id]&&<p role="alert" className="text-red-700 dark:text-red-300">{rowErrors[p.id]}</p>}
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-500/30 pt-3">
                <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
                  <input className="size-5 shrink-0" type="checkbox" disabled={!!reason || (tab==='approved'?!ready:!reviewerPassed(p.suggestions?.email_review,draft))} checked={selected.includes(id)}
                    onChange={e=>{setSelected(old=>e.target.checked?[...old,id]:old.filter(x=>x!==id));setConfirm('');}}/>
                  Select {p.title}
                </label>
                {!p.approved_at&&<button type="button" className={primary+' w-full sm:w-auto'} disabled={!!reason || !reviewerPassed(p.suggestions?.email_review,draft)} onClick={()=>void run('approve',r)}>Approve this draft</button>}
                {!!p.approved_at&&<button type="button" className={button} onClick={async()=>{
                  if(lock.current||busy)return;lock.current=true;setBusy(true);setConfirm('');
                  try{const {lead}=await post<{lead:Prospect}>(base,{id:p.id,version:p.version,action:{kind:'save_draft',draft:p.draft}},'PATCH');replaceLead(lead);setReport(old=>[...old,p.title+' returned to review · nothing sent']);}
                  catch(e){setReport(old=>[...old,e instanceof Error?e.message:'Could not return draft to review']);}
                  finally{lock.current=false;setBusy(false);}
                }}>Return to review</button>}
              </div>
            </div>
          </details>
        </article>;})}
      </div>
      {duplicate && <p>Choose only one prospect per email address.</p>}
      {tab==='approved' && connected!==sender && <p>Connect {sender} before sending.</p>}
      {chosen.length>20 && <p>Select up to 20. Earlier attempts count toward the rolling 24-hour limit.</p>}
      {currentRows.length>0&&batchControls}
      {allowed && confirm===signature && <div id="email-send-confirm" className="scroll-mt-24 space-y-3 rounded-xl border border-amber-500 p-3 [overflow-wrap:anywhere]">
        <strong>Send {approved.length} individual emails from {sender}?</strong>
        {approved.map(r=><details key={r.id}><summary className="cursor-pointer">{r.draft.destination} · {r.draft.subject}</summary><EmailPreview body={r.draft.body} fallback /></details>)}
        <p>Keep this page open until processing finishes. Up to 20 per batch and 100 attempts per rolling 24 hours.</p>
        <button className={primary} onClick={()=>run('send')}>Confirm &amp; send</button> <button className={button} onClick={()=>setConfirm('')}>Cancel</button>
      </div>}
    </fieldset>}
  {tab==='missing' && <section className="rounded-xl border border-slate-500/30 p-3 text-sm">
    <h3 className="font-semibold">Contact research · {missing.length} without email</h3>
    <p className="my-2">These prospects stay in Pipeline for phone or LinkedIn outreach. Review published addresses before sending.</p>
    <button className={button} disabled={busy||!missing.length} onClick={()=>run('find')}>Find missing emails</button>
    {missing.map(({p,id,draft})=><div className="mt-3 border-t border-slate-500/20 py-2 [overflow-wrap:anywhere]" key={id}>
      <strong>{p.title}</strong>
      <p>{lookupReport[id]}</p>
      {matches[id]?.map(o=><div key={o.destination}>
        <button disabled={busy} className={button+' break-all'} onClick={()=>edit(id,{...draft,destination:o.destination})}>{o.destination}</button>
        {o.source.startsWith('https://') && <a href={o.source} target="_blank" rel="noreferrer" className="ml-2 underline">Source</a>}
      </div>)}
    </div>)}
  </section>}
  </section>;
}
