'use client';

import type { Prospect } from '@/lib/levelupos/sales';

export type QueueStatus = 'review' | 'approved' | 'missing' | 'sent' | 'replied';
export const queueButton = 'min-h-11 rounded-lg border border-slate-500/50 px-3 py-2 text-sm font-semibold hover:border-amber-500 focus-visible:outline-2 focus-visible:outline-amber-500 disabled:opacity-40';
export const queuePrimary = queueButton + ' bg-amber-400 text-slate-950';

export function QueueStatuses({active, counts, onChange, missingLabel, busy}:{
  active:QueueStatus; counts:Record<QueueStatus,number>; onChange:(v:QueueStatus)=>void; missingLabel:string; busy:boolean;
}) {
  const items: [QueueStatus,string][] = [['review','Review drafts'],['approved','Approved'],['missing',missingLabel],['sent','Sent'],['replied','Replied']];
  return <div role="group" aria-label="Outreach status" className="grid grid-cols-2 gap-1 rounded-xl bg-slate-500/10 p-1 sm:grid-cols-5">
    {items.map(([id,label])=><button key={id} type="button" disabled={busy} aria-pressed={active===id} onClick={()=>onChange(id)}
      className="flex min-h-11 min-w-0 items-center justify-between gap-2 rounded-lg px-2 py-2 text-left text-xs font-semibold aria-pressed:bg-amber-400 aria-pressed:text-slate-950 focus-visible:outline-2 focus-visible:outline-amber-500 sm:text-sm">
      <span>{label}</span><span className="shrink-0 tabular-nums">{counts[id]}</span>
    </button>)}
  </div>;
}

export function historyRows(leads:Prospect[], channel:'email'|'linkedin', replied:boolean) {
  return leads.filter(p=>p.touches.some(t=>t.channel===channel) && Boolean(p.replied_at)===replied);
}
export function OutreachHistory({leads,channel,replied}:{leads:Prospect[];channel:'email'|'linkedin';replied:boolean}) {
  const rows=historyRows(leads,channel,replied);
  return <div className="space-y-3">
    {!rows.length&&<p className="rounded-xl border border-slate-500/30 p-5 text-center text-sm">No {replied?'replies':'recorded messages'} yet.</p>}
    {rows.map(p=><article className="min-w-0 rounded-xl border border-slate-500/30 p-3 [overflow-wrap:anywhere]" key={p.id}>
      <h3 className="font-semibold">{p.title}</h3>
      {p.touches.filter(t=>t.channel===channel).map((t,i)=><details key={i} className="my-2 text-sm">
        <summary className="min-h-11 cursor-pointer py-2">{new Date(t.at).toLocaleDateString()} · {t.subject || (channel==='linkedin'?'LinkedIn message':t.destination)}</summary>
        <p className="text-xs opacity-75">{t.destination}</p><p className="mt-2 whitespace-pre-wrap">{t.body}</p>
      </details>)}
    </article>)}
  </div>;
}
