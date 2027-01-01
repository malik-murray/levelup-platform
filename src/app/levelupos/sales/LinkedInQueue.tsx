'use client';

import { useRef, useState } from 'react';
import { canApprove, initialDraft, knownContact, validContact, type Action, type ContactOption, type Draft, type Prospect } from '@/lib/levelupos/sales';
import { QueueStatuses, OutreachHistory, historyRows, queueButton as button, queuePrimary as primary, type QueueStatus } from './OutreachQueueUI';
import { countReadyReserves, reserveLabel } from '@/lib/levelupos/sales-queue';

const route='/api/levelupos/sales';
const field='mt-1 block w-full min-w-0 rounded-lg border border-slate-500/50 bg-transparent p-2 text-base';
const key=(p:Prospect)=>p.id+':'+p.version;

export function linkedInDraft(p:Prospect):Draft {
  return p.draft.channel==='linkedin'
    ? {...p.draft,destination:knownContact(p,'linkedin')}
    : initialDraft(p.suggestions,knownContact(p,'linkedin'),'linkedin');
}

type Props={leads:Prospect[];busy:boolean;setBusy:(v:boolean)=>void;replaceLead:(p:Prospect)=>void};
export default function LinkedInQueue({leads,busy,setBusy,replaceLead}:Props) {
  const [tab,setTab]=useState<QueueStatus>('review');
  const [edits,setEdits]=useState<Record<string,Draft>>({});
  const [options,setOptions]=useState<Record<string,ContactOption[]>>({});
  const [notice,setNotice]=useState('');
  const [confirm,setConfirm]=useState('');
  const lock=useRef(false);
  const rows=leads.filter(p=>p.stage==='new'&&!p.touches.length&&!p.replied_at&&(!p.approved_at||p.draft.channel==='linkedin') &&
    (p.draft.channel==='linkedin'||!!knownContact(p,'linkedin')||!!p.suggestions.linkedin_body))
    .map(p=>({p,id:key(p),draft:edits[key(p)]||linkedInDraft(p)}))
    .sort((a,b)=>(b.p.research_evidence?.score??0)-(a.p.research_evidence?.score??0)||a.p.rank-b.p.rank);
  const review=rows.filter(r=>!r.p.approved_at&&validContact('linkedin',linkedInDraft(r.p).destination));
  const missing=rows.filter(r=>!r.p.approved_at&&!validContact('linkedin',linkedInDraft(r.p).destination));
  const approved=rows.filter(r=>!!r.p.approved_at);
  const counts={review:review.length,approved:approved.length,missing:missing.length,sent:historyRows(leads,'linkedin',false).length,replied:historyRows(leads,'linkedin',true).length};
  const current=tab==='review'?review:tab==='approved'?approved:tab==='missing'?missing:[];
  const ready=(p:Prospect,draft:Draft)=>draft.body.length<=5000&&canApprove({...p,draft});
  async function patch(p:Prospect,action:Action){
    const res=await fetch(route,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:p.id,version:p.version,action})});
    const data=await res.json();
    if(!res.ok)throw Error(data.error||'Could not save outreach.');
    const lead=data.lead as Prospect;
    replaceLead(lead);
    return lead;
  }
  async function action(p:Prospect,draft:Draft,kind:'save'|'approve'|'edit'|'record'|'find'){
    if(lock.current||busy)return;
    if(kind==='approve'&&(p.approved_at||!ready(p,draft)))return;
    if(kind==='record'&&(!p.approved_at||p.draft.channel!=='linkedin'||!ready(p,p.draft)||confirm!==key(p)))return;
    if(kind==='edit'&&(!p.approved_at||p.draft.channel!=='linkedin'))return;
    if((kind==='save'||kind==='find')&&p.approved_at)return;
    lock.current=true;setBusy(true);setNotice('');setConfirm('');
    try {
      if(kind==='find'){
        const res=await fetch(route+'/contacts?id='+encodeURIComponent(p.id),{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
        const data=await res.json();
        if(!res.ok)throw Error(data.error||'Contact lookup failed.');
        const found=(data.linkedin as ContactOption[]).filter(o=>validContact('linkedin',o.destination));
        setOptions(prev=>({...prev,[key(p)]:found}));
        if(found.length===1)setEdits(prev=>({...prev,[key(p)]:{...draft,destination:found[0].destination}}));
        setNotice(found.length?'Review the published profile and save your draft.':'No LinkedIn profile found on the checked sources.');
      }else if(kind==='record'){
        await patch(p,{kind:'record_contact'});
        setNotice(p.title+' · manual LinkedIn contact recorded.');
      }else if(kind==='edit'){
        await patch(p,{kind:'save_draft',draft:p.draft});
        setNotice(p.title+' · returned to review.');
      }else{
        const saved=await patch(p,{kind:'save_draft',draft});
        if(kind==='approve'){
          if(saved.draft.channel!=='linkedin'||saved.draft.destination!==draft.destination.trim()||saved.draft.subject!==draft.subject.trim()||saved.draft.body!==draft.body.trim())throw Error('Review the saved changes before approval.');
          const result=await patch(saved,{kind:'approve'});
          if(!result.approved_at)throw Error('Approval was not confirmed. Refresh to check.');
          setNotice(p.title+' · approved. Nothing sent.');
        }else setNotice(p.title+' · draft saved.');
      }
    }catch(e){setNotice(e instanceof Error?e.message:'Request failed.');}
    finally{lock.current=false;setBusy(false);}
  }
  return <section aria-label="LinkedIn queue" className="min-w-0 space-y-4">
    <div><h2 className="text-xl font-bold">LinkedIn queue</h2><p className="mt-1 text-sm opacity-75">Review a message, open the profile, send it yourself, then record it here. {reserveLabel('linkedin', countReadyReserves(leads).linkedin)}</p></div>
    <QueueStatuses active={tab} counts={counts} missingLabel="Missing profile" busy={busy} onChange={v=>{setTab(v);setConfirm('');}}/>
    {notice&&<p role="status" className="rounded-lg border border-slate-500/30 p-3 text-sm">{notice}</p>}
    {(tab==='sent'||tab==='replied')?<OutreachHistory leads={leads} channel="linkedin" replied={tab==='replied'}/>:<>
      {!current.length&&<p className="rounded-xl border border-slate-500/30 p-5 text-center text-sm">No {tab==='approved'?'approved messages':tab==='missing'?'missing LinkedIn profiles':'drafts awaiting review'}.</p>}
      {current.map(({p,id,draft})=><article key={id} className="min-w-0 rounded-xl border border-slate-500/30 p-3 text-sm [overflow-wrap:anywhere]">
        <details>
          <summary className="min-h-11 cursor-pointer py-2"><span className="font-semibold">{p.title}</span>{p.research_evidence&&<span className="ml-2 text-xs opacity-75">{p.research_evidence.score}/10</span>}
            <span className="mt-1 block text-xs opacity-75">{draft.destination||'Missing LinkedIn profile'}</span></summary>
          <fieldset disabled={busy} className="min-w-0 space-y-3">
            <p className="rounded-lg bg-slate-500/5 p-3 whitespace-pre-wrap">{draft.body||'No message yet.'}</p>
            {!p.approved_at&&<details open={tab==='missing'||undefined} className="rounded-lg border border-slate-500/30 p-2">
            <summary className="min-h-11 cursor-pointer py-2 font-semibold">Edit draft</summary>
            <label className="block">LinkedIn profile<input className={field} maxLength={260} value={draft.destination} onChange={e=>setEdits(old=>({...old,[id]:{...draft,destination:e.target.value}}))}/></label>
            {p.research_evidence?.alternatives?.linkedin?.source.startsWith('https://')&&<a className="text-sm underline" href={p.research_evidence.alternatives.linkedin.source} target="_blank" rel="noreferrer">Published profile source</a>}
            {!p.approved_at&&!validContact('linkedin',draft.destination)&&<button className={button} type="button" onClick={()=>void action(p,draft,'find')}>Find LinkedIn profile</button>}
            {options[id]?.map(o=><div key={o.destination}><button className={button+' break-all'} type="button" onClick={()=>setEdits(old=>({...old,[id]:{...draft,destination:o.destination}}))}>{o.destination}</button>{o.source.startsWith('https://')&&<a className="ml-2 underline" href={o.source} target="_blank" rel="noreferrer">Source</a>}</div>)}
            <label className="block">Message<textarea className={field} rows={7} maxLength={5000} value={draft.body} onChange={e=>setEdits(old=>({...old,[id]:{...draft,body:e.target.value}}))}/></label>
            </details>}
            <div className="flex flex-wrap gap-2 border-t border-slate-500/30 pt-3">
              {!p.approved_at?<><button className={button} disabled={!edits[id]} type="button" onClick={()=>void action(p,draft,'save')}>Save draft</button>
                <button className={primary+' w-full sm:w-auto'} disabled={!ready(p,draft)} type="button" onClick={()=>void action(p,draft,'approve')}>Approve this draft</button></>:
                <><button className={button} type="button" onClick={()=>void action(p,draft,'edit')}>Return to review</button>
                {ready(p,p.draft)&&<><a className={primary+' inline-flex items-center'} href={p.draft.destination} target="_blank" rel="noopener noreferrer">Open LinkedIn</a>
                  <button className={button} type="button" onClick={async()=>{try{await navigator.clipboard.writeText(p.draft.body);setNotice('Message copied. Send it on LinkedIn yourself.');}catch{setNotice('Copy unavailable. Select the message text manually.');}}}>Copy message</button>
                  <button className={button} type="button" onClick={()=>setConfirm(id)}>Mark sent on LinkedIn</button></>}
                {confirm===id&&<div className="w-full rounded-lg border border-amber-500 p-3"><p>Confirm only if you already sent this message on LinkedIn.</p><div className="mt-2 flex flex-wrap gap-2">
                  <button className={primary} type="button" onClick={()=>void action(p,draft,'record')}>Confirm manual contact</button><button className={button} type="button" onClick={()=>setConfirm('')}>Cancel</button>
                </div></div>}</>}
            </div>
          </fieldset>
        </details>
      </article>)}
    </>}
  </section>;
}
