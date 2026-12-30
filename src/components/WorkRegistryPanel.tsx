import Link from 'next/link';
import type { SupabaseClient } from '@supabase/supabase-js';
import {leaseState,summarizeWork,workStatusLabels,type WorkItem,type WorkLease} from '@/lib/levelupos/work-registry';
type Props={db:SupabaseClient;userId:string;compact?:boolean};
const shell='min-w-0 rounded-2xl border border-slate-400/30 p-4 sm:p-5 space-y-3';
export default async function WorkRegistryPanel({db,userId,compact=false}:Props){
 const [work,locks]=await Promise.all([
  db.from('levelupos_work_registry').select('id,title,agent,status,priority,pr_number,next_action,depends_on,updated_at',{count:'exact'}).eq('user_id',userId).not('status','in','(completed,cancelled)').order('priority').order('updated_at',{ascending:false}).limit(50),
  db.from('levelupos_work_leases').select('work_id,resource,expires_at,heartbeat_at',{count:'exact'}).eq('user_id',userId).order('expires_at').limit(100)
 ]);
 if(work.error||locks.error)return <section className={shell} aria-label="Work registry"><h2 className="text-lg font-semibold">Work registry</h2><p role="status" className="text-sm">Coordination data unavailable. Existing agent queues remain independent; do not assume resources are free.</p></section>;
 const items=(work.data??[]) as WorkItem[],leases=(locks.data??[]) as WorkLease[];
 const now=Date.now(),summary=summarizeWork(items,leases,now);
 const partial=(work.count??items.length)>items.length||(locks.count??leases.length)>leases.length;
 return <section id="work-registry" aria-label="Work registry" className={shell}>
  <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">Work registry</h2>{compact&&<Link href="/levelupos/development#work-registry" className="min-h-11 inline-flex items-center text-sm font-semibold underline underline-offset-4">Open coordination</Link>}</div>
  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{[['Working / testing',summary.inProgress],['Blocked',summary.blocked],['Review',summary.needsReview],['Stale reservations',summary.awaitingReconciliation]].map(([label,n])=><div key={label} className="min-w-0 rounded-lg bg-slate-500/10 p-3"><p className="break-words text-xs">{label}</p><p className="text-xl font-bold tabular-nums">{n}</p></div>)}</div>
  {partial&&<p role="status" className="text-xs">Counts reflect the loaded records only ({items.length}/{work.count??items.length} work items, {leases.length}/{locks.count??leases.length} reservations).</p>}
  {summary.awaitingReconciliation>0&&<p role="status" className="rounded-lg border border-amber-500/50 p-3 text-sm">Expired reservations are still held. Reconcile the previous work before releasing them.</p>}
  {!items.length&&<p className="text-sm opacity-75">No active registered work. Other agents may still be working outside the registry.</p>}
  {!!items.length&&<ul className="space-y-2">{summary.ordered.slice(0,compact?3:50).map(item=><li key={item.id} className="min-w-0 rounded-xl border border-slate-500/20 p-3 space-y-1">
   <div className="flex flex-wrap justify-between items-start gap-1"><h3 className="min-w-0 break-words text-sm font-semibold">{item.title}</h3><span className="text-xs font-medium">{workStatusLabels[item.status]} · P{item.priority}</span></div>
   <p className="text-xs capitalize opacity-75">{item.agent}{item.depends_on.length?' · '+item.depends_on.length+' dependencies':''}</p>
   {item.next_action&&<p className="break-words text-sm">{item.next_action}</p>}
   {item.pr_number&&<a className="inline-flex min-h-11 items-center text-sm underline" href={'https://github.com/malik-murray/levelup-platform/pull/'+item.pr_number} target="_blank" rel="noreferrer">PR #{item.pr_number}</a>}
   {!compact&&leases.filter(l=>l.work_id===item.id).map(l=><p key={l.resource} className="break-all text-xs"><strong>{leaseState(l,now)}:</strong> {l.resource}</p>)}
  </li>)}</ul>}
  {!compact&&leases.some(l=>!items.some(i=>i.id===l.work_id))&&<details><summary className="cursor-pointer text-sm font-medium">Other held resources</summary><ul className="space-y-2 pt-2">{leases.filter(l=>!items.some(i=>i.id===l.work_id)).map(l=><li key={l.resource} className="break-all text-xs">{leaseState(l,now)}: {l.resource}</li>)}</ul></details>}
  <p className="text-xs opacity-75">Registered work only. Existing approvals are unchanged. Reservations coordinate participating workers; they cannot stop an unregistered session.</p>
 </section>;
}
