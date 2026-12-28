import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getAuthenticatedUser } from '@/lib/auth/getAuthenticatedUser';
import { resolveAccessTierForUser } from '@/lib/access/getUserAccess';
import { AGENT_SCOPES,SCOPE_LABELS,validScope,type AgentScope } from '@/lib/levelupos/agent-context';
import { sourceUrl } from '@/lib/levelupos/market-agent';

export const dynamic='force-dynamic';
export const metadata={title:'LevelUpOS | Ask an agent'};
type Question={id:string;scope:AgentScope;question:string;created_at:string;status:'pending'|'answered';answer:string|null;answered_at:string|null;sources:{title:string;url:string}[]};
const date=(s:string)=>new Date(s).toLocaleString('en-US',{timeZone:'America/New_York',dateStyle:'medium',timeStyle:'short'});
async function submitQuestion(form:FormData){
    'use server';
    const auth=await getAuthenticatedUser();if(!auth)redirect('/login');
    if(await resolveAccessTierForUser(auth.user,auth.supabase)!=='full')redirect('/upgrade');
    const scope=form.get('scope'),question=form.get('question');
    if(!validScope(scope)||typeof question!=='string'||!question.trim()||question.trim().length>1500)redirect('/levelupos/ask?error=invalid');
    const {count,error:countError}=await auth.supabase.from('levelupos_agent_questions').select('id',{count:'exact',head:true}).eq('user_id',auth.user.id).eq('status','pending');
    if(countError||count===null)redirect('/levelupos/ask?error=save');
    if(count>=20)redirect('/levelupos/ask?error=limit');
    const {error}=await auth.supabase.from('levelupos_agent_questions').insert({user_id:auth.user.id,scope,question:question.trim()});
    if(error)redirect('/levelupos/ask?error=save');
    redirect('/levelupos/ask?agent='+scope+'&sent=1');
}
export default async function AskPage({searchParams}:{searchParams:Promise<{agent?:string;sent?:string;error?:string}>}){
    const auth=await getAuthenticatedUser();if(!auth)redirect('/login');
    if(await resolveAccessTierForUser(auth.user,auth.supabase)!=='full')redirect('/upgrade');
    const params=await searchParams;
    const scope=validScope(params.agent)?params.agent:'markets';
    const {data,error}=await auth.supabase.from('levelupos_agent_questions').select('id,scope,question,created_at,status,answer,answered_at,sources').eq('user_id',auth.user.id).order('created_at',{ascending:false}).limit(50);
    const questions=(data??[]) as Question[];
    return <main className="mx-auto max-w-4xl space-y-6 px-2 py-4 text-slate-900 dark:text-slate-100 sm:px-4">
        <nav className="flex flex-wrap gap-4 text-sm font-medium"><Link href="/dashboard" className="hover:underline">← Dashboard</Link><Link href="/levelupos/context" className="hover:underline">Agent context</Link><Link href="/markets/agent" className="hover:underline">Market agent</Link></nav>
        <header><h1 className="text-3xl font-bold">Ask an agent</h1><p className="mt-2 text-sm">Choose any agent. Private questions are researched and answered during the daily morning agent sweep at around 8 AM Eastern. Weekly agent reports keep their normal schedule. No separate AI API billing.</p></header>
        <form action={submitQuestion} className="space-y-3 rounded-2xl border border-slate-500/35 p-4 sm:p-5">
            <label htmlFor="scope" className="block font-semibold">Agent</label><select id="scope" name="scope" defaultValue={scope} className="w-full rounded-lg border border-slate-500/40 bg-transparent p-3">{AGENT_SCOPES.map(s=><option key={s} value={s} className="text-slate-900">{SCOPE_LABELS[s]}</option>)}</select>
            <label htmlFor="question" className="block font-semibold">Your question</label><textarea id="question" name="question" required maxLength={1500} rows={4} placeholder="What changed this week, and what should I consider doing next?" className="w-full rounded-lg border border-slate-500/40 bg-transparent p-3"/>
            <p className="text-xs text-slate-500 dark:text-slate-400">Do not include passwords, account numbers, or other credentials. Agents cannot make trades, transfer money, or submit applications for you.</p>
            <div className="flex flex-wrap items-center gap-3"><button type="submit" className="rounded-lg bg-amber-400 px-5 py-2.5 font-semibold text-slate-950">Send question</button><a href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer" className="text-sm underline">Ask in ChatGPT now instead</a></div>
            {params.sent==='1'&&<p role="status" className="text-sm font-semibold text-emerald-600 dark:text-emerald-300">Question queued. Your answer will appear below after processing.</p>}
            {params.error&&<p role="alert" className="text-sm text-amber-600 dark:text-amber-200">{params.error==='limit'?'You already have 20 pending questions. Wait for answers before adding more.':params.error==='invalid'?'Choose an agent and enter a question of up to 1500 characters.':'Question could not be saved. Please retry.'}</p>}
        </form>
        <section className="rounded-2xl border border-slate-500/35 p-4 sm:p-5"><div className="flex items-center justify-between gap-3"><h2 className="text-xl font-bold">Question inbox</h2><Link href="/levelupos/ask" className="text-sm underline">Refresh answers</Link></div>
            {error?<p className="mt-3 text-sm">Inbox unavailable. Refresh to retry.</p>:questions.length===0?<p className="mt-3 text-sm">No questions yet.</p>:<ul className="mt-3 divide-y divide-slate-500/25">{questions.map(q=><li key={q.id} className="space-y-2 py-4"><div className="flex flex-wrap items-center gap-2 text-xs"><span className="font-semibold">{SCOPE_LABELS[q.scope]}</span><span>{date(q.created_at)} ET</span><span className={'rounded-full px-2 py-1 '+(q.status==='answered'?'bg-emerald-500/15 text-emerald-700 dark:text-emerald-200':'bg-amber-500/15 text-amber-700 dark:text-amber-200')}>{q.status==='answered'?'Answered':'Pending'}</span></div><p className="font-semibold whitespace-pre-wrap">{q.question}</p>{q.answer&&<div className="rounded-lg bg-slate-500/10 p-3 text-sm"><p className="whitespace-pre-wrap">{q.answer}</p>{q.answered_at&&<p className="mt-3 text-xs opacity-70">Answered {date(q.answered_at)} ET</p>}{Array.isArray(q.sources)&&q.sources.length>0&&<ul className="mt-2 space-y-1">{q.sources.map((s,i)=>sourceUrl(s.url)&&<li key={i}><a href={sourceUrl(s.url)!} target="_blank" rel="noopener noreferrer" className="underline">{s.title}</a></li>)}</ul>}</div>}</li>)}</ul>}
            {questions.length===50&&<p className="mt-3 text-xs">Showing the 50 most recent questions.</p>}
        </section>
    </main>;
}
