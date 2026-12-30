import Link from 'next/link';
import WorkRegistryPanel from '@/components/WorkRegistryPanel';
import { randomUUID } from 'node:crypto';
import { redirect } from 'next/navigation';
import { getAuthenticatedUser } from '@/lib/auth/getAuthenticatedUser';
import { resolveAccessTierForUser } from '@/lib/access/getUserAccess';
import { DEV_SETTINGS, DEV_TASKS, OWNER_FIELDS, TASK_FIELDS, LABELS, isWorkerStale, qaEvidence, type DevelopmentTask } from '@/lib/levelupos/development-agent';
import { developmentAction } from './actions';
import { DevelopmentSubmit } from './DevelopmentSubmit';
export const dynamic='force-dynamic';
export const metadata={title:'LevelUpOS | Development'};
const button='rounded-lg bg-amber-400 px-4 py-2.5 text-sm font-semibold text-black hover:bg-amber-300';
const secondary='rounded-lg border border-slate-400/50 px-4 py-2.5 text-sm font-medium';
const panel='rounded-2xl border border-slate-400/30 p-4 sm:p-5';
const waiting=['proposed','needs_input','review'];
const terminal=['completed','declined'];
const timestamp=(v:string|null)=>v?new Date(v).toLocaleString('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'Not yet';
function TaskFields({task,inCenter=false}:{task:DevelopmentTask;inCenter?:boolean}){
  return <><input type="hidden" name="center" value={inCenter?"1":"0"}/><input type="hidden" name="id" value={task.id}/><input type="hidden" name="revision" value={task.revision}/><input type="hidden" name="task_version" value={task.updated_at}/><input type="hidden" name="head_sha" value={task.head_sha??''}/></>;
}
function TaskCard({task,inCenter=false}:{task:DevelopmentTask;inCenter?:boolean}){
  const urgent=task.severity==='critical'||task.severity==='high';
  return <article className={panel}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">{LABELS[task.status]}</span>
      <span className={'rounded-full px-2 py-0.5 text-xs capitalize '+(urgent?'bg-red-100 text-red-800':'bg-slate-100 text-slate-700')}>{task.severity}</span>
    </div>
    <h3 className="mt-2 break-words text-lg font-semibold">{task.title}</h3>
    <p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-600 dark:text-slate-300">{task.description}</p>
    {(task.evidence||task.acceptance||task.validation_summary)&&<details className="mt-3 text-sm" open={waiting.includes(task.status)}>
      <summary className="cursor-pointer font-semibold">Evidence &amp; acceptance criteria</summary>
      <div className="mt-2 space-y-3 whitespace-pre-wrap break-words">
        {task.evidence&&<p><strong>Evidence:</strong> {task.evidence}</p>}
        {task.acceptance&&<p><strong>Required checks:</strong> {task.acceptance}</p>}
        {task.validation_summary&&<p><strong>Test results:</strong> {task.validation_summary}</p>}
        {qaEvidence(task)&&<a href={qaEvidence(task)!.url} target="_blank" rel="noopener noreferrer" className="underline">Verified preview QA evidence</a>}
        {task.status==='review'&&!qaEvidence(task)&&<p role="status">Awaiting exact-commit QA evidence before merge approval.</p>}
      </div>
    </details>}
    {task.pr_number&&<a className="mt-3 block text-sm font-medium underline" href={'https://github.com/malik-murray/levelup-platform/pull/'+task.pr_number} target="_blank" rel="noreferrer">Pull request #{task.pr_number} ↗</a>}
    {task.question&&<p className="mt-3 rounded-lg bg-amber-100 p-3 text-sm text-amber-950">{task.question}</p>}
    {task.user_response&&<p className="mt-2 break-words text-sm"><strong>Your answer:</strong> {task.user_response}</p>}
    {task.status==='review'&&<p className="mt-3 text-xs">Approving permits merging and deploying this tested PR revision only. Extra production migrations or destructive actions still require specific approval.</p>}
    {['proposed','review','requested','approved','needs_input','blocked'].includes(task.status)&&<div className="mt-4 flex flex-wrap gap-2">
      {task.status==='proposed'&&<form action={developmentAction}><TaskFields task={task} inCenter={inCenter}/><input type="hidden" name="action" value="approve"/><DevelopmentSubmit className={button}>Approve build</DevelopmentSubmit></form>}
      {task.status==='review'&&task.tests_passed&&qaEvidence(task)&&<form action={developmentAction}><TaskFields task={task} inCenter={inCenter}/><input type="hidden" name="action" value="merge"/><DevelopmentSubmit className={button}>Approve merge &amp; deploy</DevelopmentSubmit></form>}
      {task.status==='needs_input'&&<form action={developmentAction} className="w-full space-y-2"><TaskFields task={task} inCenter={inCenter}/><input type="hidden" name="action" value="reply"/><label className="block text-sm font-medium">Your answer<textarea name="response" required maxLength={4000} rows={2} className="mt-1 w-full rounded-lg border border-slate-400/50 bg-transparent p-2"/></label><DevelopmentSubmit className={button}>Send answer</DevelopmentSubmit></form>}
      <form action={developmentAction}><TaskFields task={task} inCenter={inCenter}/><input type="hidden" name="action" value="decline"/><DevelopmentSubmit className={secondary}>Decline</DevelopmentSubmit></form>
    </div>}
    <p className="mt-4 text-xs text-slate-500">Updated {timestamp(task.updated_at)} ET</p>
  </article>;
}
export default async function DevelopmentPage({searchParams}:{searchParams:Promise<{result?:string;center?:string}>}){
  const auth=await getAuthenticatedUser(); if(!auth) redirect('/login');
  if(await resolveAccessTierForUser(auth.user,auth.supabase)!=='full')redirect('/upgrade?app=levelupos');
  const {result,center}=await searchParams;
  const inCenter=center==='1';
  const {data:settings,error}=await auth.supabase.from(DEV_SETTINGS).select(OWNER_FIELDS).eq('user_id',auth.user.id).maybeSingle();
  const header=<header><Link href={inCenter?"/levelupos/chief-of-staff":"/levelupos"} className="text-sm font-medium text-amber-700 dark:text-amber-300">‹ Command center</Link><h1 className="mt-2 text-3xl font-bold">Development Agent</h1></header>;
  if(error||!settings)return <main className="mx-auto max-w-5xl space-y-5 px-4 pb-28 pt-6">{header}<p role="status" className={panel}>Development access is not provisioned for this account. The agent cannot run changes without an authorized queue.</p></main>;
  const {data:rows,error:taskError}=await auth.supabase.from(DEV_TASKS).select(TASK_FIELDS).eq('user_id',auth.user.id).order('updated_at',{ascending:false}).limit(100);
  const tasks=(rows??[]) as unknown as DevelopmentTask[];
  const actions=tasks.filter(t=>waiting.includes(t.status));
  const active=tasks.filter(t=>!waiting.includes(t.status)&&!terminal.includes(t.status));
  const history=tasks.filter(t=>terminal.includes(t.status));
  const messages:Record<string,string>={saved:'Saved.',stale:'This item changed or is not ready. Refresh and review it again.',invalid:'Invalid request.',error:'Could not save. Retry.',unavailable:'Agent access is unavailable.'};
  return <main className="mx-auto max-w-5xl space-y-6 px-4 pb-28 pt-6 sm:px-6">
    {header}
    {result&&messages[result]&&<p role="status" className="rounded-xl border border-slate-400/40 p-3 text-sm">{messages[result]}</p>}
    <section className={panel+' flex flex-wrap items-center justify-between gap-4'}>
      <div><p className="text-lg font-semibold">{!settings.enabled?'Paused':isWorkerStale(settings.last_checked_at)?'Enabled · awaiting check-in':'Monitoring hourly'}</p>
        <p className="mt-1 text-sm text-slate-500">Last check: {timestamp(settings.last_checked_at)}{settings.last_checked_at?' ET':''}</p>
        {settings.last_summary&&<p className="mt-2 break-words text-sm">{settings.last_summary}</p>}
      </div><form action={developmentAction}><input type="hidden" name="center" value={inCenter?"1":"0"}/><input type="hidden" name="settings_version" value={settings.updated_at}/><input type="hidden" name="action" value={settings.enabled?'pause':'enable'}/><DevelopmentSubmit className={settings.enabled?secondary:button}>{settings.enabled?'Pause worker':'Enable 24/7 checks'}</DevelopmentSubmit></form>
      <p className="w-full text-xs text-slate-500">Pausing prevents new work on the next worker check; an in-flight operation may need to stop at its next checkpoint. ChatGPT sends material updates.</p>
    </section>
    <WorkRegistryPanel db={auth.supabase} userId={auth.user.id}/>
    {taskError?<p role="alert">Queue unavailable. Refresh to retry.</p>:<>
      <section className="grid grid-cols-3 gap-2 sm:gap-4">{[['Needs you',actions.length],['In progress',active.length],['Completed',history.filter(t=>t.status==='completed').length]].map(([label,n])=><div key={label} className="rounded-xl border border-slate-400/30 p-3 sm:p-4"><p className="text-xs text-slate-500">{label}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{n}</p></div>)}</section>
      <section className="space-y-3"><h2 className="text-xl font-semibold">Needs your attention</h2>{actions.length?actions.map(t=><TaskCard key={t.id} task={t} inCenter={inCenter}/>):<p className="text-sm text-slate-500">No decisions waiting.</p>}</section>
      <details className={panel}><summary className="cursor-pointer font-semibold">Request a feature or report a bug</summary><form action={developmentAction} className="mt-4 space-y-3">
        <input type="hidden" name="center" value={inCenter?"1":"0"}/><input type="hidden" name="action" value="request"/><input type="hidden" name="request_id" value={randomUUID()}/>
        <label className="block text-sm font-medium">Title<input name="title" required maxLength={180} className="mt-1 w-full rounded-lg border border-slate-400/50 bg-transparent p-2"/></label>
        <label className="block text-sm font-medium">What should change?<textarea name="description" required maxLength={6000} rows={3} className="mt-1 w-full rounded-lg border border-slate-400/50 bg-transparent p-2"/></label>
        <DevelopmentSubmit className={button}>Submit for inspection</DevelopmentSubmit>
      </form></details>
      <section className="space-y-3"><h2 className="text-xl font-semibold">Work queue</h2>{active.length?active.map(t=><TaskCard key={t.id} task={t} inCenter={inCenter}/>):<p className="text-sm text-slate-500">No active work.</p>}</section>
      <details className="space-y-3"><summary className="cursor-pointer text-lg font-semibold">History ({history.length})</summary>{history.map(t=><TaskCard key={t.id} task={t} inCenter={inCenter}/>)}</details>
    </>}
  </main>;
}


