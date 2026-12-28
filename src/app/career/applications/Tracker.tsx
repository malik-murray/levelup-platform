'use client';
import {useCallback,useEffect,useState} from 'react';
import Link from 'next/link';
import {CHIEF_CHANGED} from '@/lib/levelupos/chief-client';
import {easternDay} from '@/lib/levelupos/chief';
import {stages,stageLabel,closedStages,recommendation,suggestStage,type Application,type ApplicationEdit,type ApplicationStage} from '@/lib/levelupos/career-applications';
type Seed=Pick<ApplicationEdit,'title'|'agency'|'announcement'|'usajobs_id'>;
type Draft=ApplicationEdit&{id:string|null;version:number};
const blank=(seed?:Seed|null):Draft=>({id:null,version:0,title:seed?.title??'',agency:seed?.agency??'',announcement:seed?.announcement??'',usajobs_id:seed?.usajobs_id??null,stage:'applied',applied_on:null,status_date:easternDay(),followup_on:null,interview_on:null,evidence:'',notes:''});
const field='min-h-11 w-full rounded-lg border border-slate-500/40 bg-transparent px-3 py-2';
const outline='inline-flex min-h-11 items-center rounded-xl border border-slate-500/40 px-3 py-2 text-sm font-semibold';
const primary='inline-flex min-h-11 items-center rounded-xl bg-amber-400 px-4 py-2 font-semibold text-slate-950 disabled:opacity-40';
const card='rounded-2xl border border-slate-500/30 p-4';
function day(s:string|null){return s?new Date(s+'T12:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'America/New_York'}):'—';}
export default function Tracker({initialJob}:{initialJob:Seed|null}){
 const [apps,setApps]=useState<Application[]>([]),[total,setTotal]=useState(0),[loaded,setLoaded]=useState(false),[draft,setDraft]=useState<Draft|null>(initialJob?blank(initialJob):null),[filter,setFilter]=useState<'active'|'all'|'referred'|'closed'>('active'),[err,setErr]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[search,setSearch]=useState('');
 const refresh=useCallback(async()=>{try{const r=await fetch('/api/career/applications',{cache:'no-store'}),d=await r.json();if(!r.ok)throw Error(d.error);setApps(d.applications);setTotal(d.total);setLoaded(true);}catch(e){setErr(e instanceof Error?e.message:'Tracker unavailable.');}},[]);
 useEffect(()=>{void refresh();},[refresh]);
 useEffect(()=>{if(!initialJob||!loaded)return;const existing=apps.find(a=>a.usajobs_id===initialJob.usajobs_id);if(existing)setDraft(d=>d?.id===null&&d.usajobs_id===existing.usajobs_id?{...existing}:d);},[initialJob,loaded,apps]);
 const today=easternDay(),active=apps.filter(a=>!closedStages.includes(a.stage)),referred=active.filter(a=>a.stage==='referred'),interviews=active.filter(a=>['interview_scheduled','interviewed'].includes(a.stage)),due=active.filter(a=>a.followup_on&&a.followup_on<=today);
 const visible=apps.filter(a=>(filter==='all'||filter==='active'&&!closedStages.includes(a.stage)||filter==='referred'&&a.stage==='referred'||filter==='closed'&&closedStages.includes(a.stage))&&[a.title,a.agency,a.announcement,a.usajobs_id].join(' ').toLowerCase().includes(search.toLowerCase()));
 function edit(a:Application){setDraft({...a});setErr('');setNotice('');}
 async function save(){if(!draft||busy)return;setBusy(true);setErr('');setNotice('');
  try{const r=await fetch('/api/career/applications',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(draft)}),d=await r.json();if(!r.ok)throw Error(d.error);
   setDraft(null);setNotice('Application saved. Chief’s career priorities have been updated.');setFilter('all');window.dispatchEvent(new Event(CHIEF_CHANGED));await refresh();
  }catch(e){setErr(e instanceof Error?e.message:'Unable to save application.');}finally{setBusy(false);}
 }
 const textField=(label:string,key:'title'|'agency'|'announcement',max:number,required=false)=><label className="block text-sm font-medium">{label}<input required={required} maxLength={max} className={field+' mt-1'} value={draft?.[key]??''} onChange={e=>setDraft(d=>d?{...d,[key]:e.target.value}:d)}/></label>;
 const dateField=(label:string,key:'applied_on'|'status_date'|'followup_on'|'interview_on',required=false)=><label className="block text-sm font-medium">{label}<input type="date" required={required} className={field+' mt-1'} value={draft?.[key]??''} onChange={e=>setDraft(d=>d?{...d,[key]:e.target.value||null}:d)}/></label>;
 return <>
  <header className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-sm font-medium text-amber-600 dark:text-amber-300">Career agent</p><h1 className="text-3xl font-bold">My applications</h1></div><button className={primary} onClick={()=>{setDraft(blank());setErr('');setNotice('');}}>+ Add application</button></div><p className="text-sm opacity-75">Track applications past the closing date. Log official status notices, interview dates and follow-ups.</p></header>
  {err&&<p role="alert" className="rounded-xl border border-red-500/40 p-3 text-sm">{err} <button className="underline" onClick={()=>void refresh()}>Refresh</button></p>}
  {notice&&<p role="status" className="rounded-xl bg-emerald-500/10 p-3 text-sm">{notice}</p>}
  {loaded&&<section aria-label="Application totals" className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[['Active',active.length],['Referred',referred.length],['Interviews',interviews.length],['Follow-ups due',due.length]].map(([label,n])=><div key={label} className={card}><p className="text-xs opacity-75">{label}</p><p className="text-2xl font-bold tabular-nums">{n}</p></div>)}</section>}
  {draft&&<form aria-label="Application editor" className={card+' space-y-4'} onSubmit={e=>{e.preventDefault();void save();}}>
    <div className="flex items-center justify-between gap-2"><h2 className="text-xl font-bold">{draft.id?'Update application':'New application'}</h2><button type="button" className={outline} onClick={()=>setDraft(null)}>Cancel</button></div>
    <div className="grid gap-3 sm:grid-cols-2">{textField('Job title','title',180,true)}{textField('Agency or employer','agency',180)}{textField('Announcement number','announcement',150)}<label className="block text-sm font-medium">USAJOBS control number (optional)<input className={field+' mt-1'} inputMode="numeric" pattern="[0-9]{7,12}" value={draft.usajobs_id??''} onChange={e=>setDraft({...draft,usajobs_id:e.target.value||null})}/></label></div>
    <label className="block text-sm font-medium">Latest notice or status message<textarea className={field+' mt-1'} rows={3} maxLength={3000} value={draft.evidence} onChange={e=>setDraft({...draft,evidence:e.target.value})} placeholder="Paste or summarize the official message"/></label>
    <button type="button" className={outline} disabled={!draft.evidence.trim()} onClick={()=>{const stage=suggestStage(draft.evidence);if(stage){setDraft({...draft,stage,status_date:today});setNotice('Suggested stage: '+stageLabel[stage]+'. Verify before saving.');}else setNotice('No clear status detected. Choose the stage yourself.');}}>Suggest stage from notice</button>
    <label className="block text-sm font-medium">Application stage<select className={field+' mt-1'} value={draft.stage} onChange={e=>setDraft({...draft,stage:e.target.value as ApplicationStage,status_date:today})}>{stages.map(s=><option key={s} value={s}>{stageLabel[s]}</option>)}</select></label>
    <div className="grid gap-3 sm:grid-cols-2">{dateField('Applied date','applied_on')}{dateField('Status notice / logged date','status_date',true)}{dateField('Next follow-up date','followup_on')}{dateField('Interview date (if confirmed)','interview_on')}</div>
    <label className="block text-sm font-medium">Notes<textarea className={field+' mt-1'} rows={2} maxLength={2000} value={draft.notes} onChange={e=>setDraft({...draft,notes:e.target.value})}/></label>
    <div className="rounded-xl bg-amber-500/10 p-3 text-sm"><strong>Recommended next action:</strong> {recommendation(draft)} {draft.stage==='referred'&&'Referral does not guarantee an interview.'}</div>
    <button disabled={busy||!draft.title.trim()} className={primary} type="submit">{busy?'Saving…':'Save application'}</button>
  </form>}
  <div className="flex flex-wrap items-center gap-2" aria-label="Application filters">{(['active','all','referred','closed'] as const).map(f=><button className={outline+(f===filter?' bg-amber-500/20':'')} key={f} aria-pressed={f===filter} onClick={()=>setFilter(f)}>{f==='all'?'All':f==='active'?'Active':f==='referred'?'Referred':'Closed'}</button>)}<input aria-label="Search applications" placeholder="Search jobs or announcements" className={field+' sm:w-auto sm:flex-1'} value={search} onChange={e=>setSearch(e.target.value)}/></div>
  {!loaded?<p className="text-sm opacity-75">Loading applications…</p>:!visible.length?<section className={card}><p className="font-semibold">No applications in this view.</p><p className="mt-1 text-sm opacity-75">Add an application you have submitted or track a vacancy directly from the Career agent.</p><Link className={outline+' mt-3'} href="/career">Browse job watch</Link></section>:<ul className="space-y-3">{visible.map(a=><li key={a.id} className={card+' space-y-3'}><div className="flex flex-wrap justify-between gap-2"><div className="min-w-0 flex-1"><h3 className="break-words text-lg font-bold">{a.title}</h3><p className="break-words text-sm opacity-80">{[a.agency,a.announcement].filter(Boolean).join(' · ')}</p></div><span className="h-fit rounded-full bg-amber-500/15 px-3 py-1 text-xs font-bold">{stageLabel[a.stage]}</span></div>
   <p className="text-xs opacity-75">Status logged {day(a.status_date)}{a.applied_on?' · Applied '+day(a.applied_on):''}</p>
   {a.evidence&&<p className="whitespace-pre-wrap break-words text-sm">{a.evidence}</p>}
   <div className="rounded-xl bg-slate-500/10 p-3 text-sm"><p className="font-semibold">Next action</p><p>{recommendation(a)}</p>{a.followup_on&&<p className={'mt-1 text-sm font-semibold '+(a.followup_on<=today&&!closedStages.includes(a.stage)?'text-amber-600 dark:text-amber-300':'')}>Follow-up {day(a.followup_on)}{a.followup_on<=today&&!closedStages.includes(a.stage)?' · due':''}</p>}{a.interview_on&&<p>Interview {day(a.interview_on)}</p>}</div>
   {a.notes&&<p className="whitespace-pre-wrap break-words text-sm opacity-80">{a.notes}</p>}
   <div className="flex flex-wrap gap-2"><button className={primary} onClick={()=>edit(a)}>Update status</button>{a.usajobs_id&&<a className={outline} href={'https://www.usajobs.gov/job/'+a.usajobs_id} target="_blank" rel="noreferrer">Official job ↗</a>}<a className={outline} href="https://www.usajobs.gov/Applicant/Application/ListApplications" target="_blank" rel="noreferrer">My USAJOBS applications ↗</a></div>
   <details className="border-t border-slate-500/25 pt-3"><summary className="cursor-pointer text-sm font-semibold">Status timeline ({a.history.length})</summary><ol className="mt-2 space-y-2 border-l border-slate-500/40 pl-3">{[...a.history].reverse().map((h,i)=><li key={i} className="text-sm"><p className="font-semibold">{stageLabel[h.stage]} · {day(h.date)}</p>{h.evidence&&<p className="whitespace-pre-wrap break-words opacity-75">{h.evidence}</p>}</li>)}</ol></details>
  </li>)}</ul>}
  {total>apps.length&&<p className="text-xs opacity-75">Showing {apps.length} of {total} recently updated records.</p>}
  <p className="text-xs opacity-75">Statuses are user-confirmed, not automatically retrieved from USAJOBS. No paid AI calls or automatic application submissions.</p>
 </>;
}
