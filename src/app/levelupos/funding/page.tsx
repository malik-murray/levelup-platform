import Link from 'next/link';
import {redirect} from 'next/navigation';
import {getAuthenticatedUser} from '@/lib/auth/getAuthenticatedUser';
import {resolveAccessTierForUser} from '@/lib/access/getUserAccess';
import {readFunding} from '@/lib/levelupos/funding-server';
import {summarizeFunding} from '@/lib/levelupos/funding';
import FundingReview from './FundingReview';
export const dynamic='force-dynamic';
export const metadata={title:'LevelUpOS | Grants & Funding Agent'};
export default async function FundingPage() {
    const auth=await getAuthenticatedUser();
    if(!auth)redirect('/login');
    if(await resolveAccessTierForUser(auth.user,auth.supabase)!=='full')redirect('/upgrade?app=levelupos');
    let result:Awaited<ReturnType<typeof readFunding>>|null=null;
    try{result=await readFunding(auth.supabase,auth.user.id);}catch{/* show explicit error */}
    const run=result?.latest, summary=result?summarizeFunding(result.opportunities,run??null,result.total):null;
    return <main className="mx-auto min-h-dvh max-w-5xl px-4 py-6 text-slate-900 dark:text-slate-100 sm:px-6">
        <nav className="mb-5 flex flex-wrap gap-4 text-sm font-medium" aria-label="Funding navigation"><Link href="/dashboard" className="hover:underline">← Dashboard</Link><Link href="/levelupos" className="hover:underline">LevelUpOS</Link><Link href="/levelupos/opportunities" className="hover:underline">Opportunity workspace</Link><Link href="/levelupos/context" className="hover:underline">Agent context</Link><Link href="/levelupos/funding" className="hover:underline">Refresh</Link></nav>
        <h1 className="text-3xl font-bold">Grants &amp; Funding Agent</h1>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Daily research around 9 AM Eastern · verified sponsor sources · ranked by business and project fit. Grants, matching funds and financing are classified separately.</p>
        {!result?<p role="status" className="mt-6 rounded-xl border border-slate-500/35 p-4">Funding feed unavailable. Refresh to retry.</p>:<>
            <section className="my-5 rounded-2xl border border-slate-500/35 p-4 sm:p-5" aria-label="Latest funding scan">
                <h2 className="text-lg font-bold">Latest research</h2>
                <p className="mt-1 text-sm">{run?run.run_date+' · '+(run.status==='complete'?'Coverage complete as reported':run.status==='partial'?'Coverage incomplete':'Research unavailable'):'Waiting for first scan.'}</p>
                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">{[['Ready to review',summary?.readyCount],['Needs verification',summary?.verificationCount],['New this scan',run?.added],['Reviewed',run?.reviewed]].map(([label,value])=><div key={String(label)} className="rounded-xl bg-slate-500/10 p-3"><p className="text-xs">{label}</p><p className="text-2xl font-bold tabular-nums">{value??'—'}</p></div>)}</div>
                {run&&<p className="mt-3 text-sm">{run.coverage} · {run.rejected} rejected · {run.refreshed} refreshed.</p>}
            </section>
            <FundingReview initial={result.opportunities} total={result.total}/>
        </>}
    </main>;
}
