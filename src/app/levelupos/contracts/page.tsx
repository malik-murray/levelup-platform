import Link from 'next/link';
import {redirect} from 'next/navigation';
import {getAuthenticatedUser} from '@/lib/auth/getAuthenticatedUser';
import {resolveAccessTierForUser} from '@/lib/access/getUserAccess';
import {readContracts} from '@/lib/levelupos/contracts-server';
import {summarizeContracts} from '@/lib/levelupos/contracts';
import ContractReview from './ContractReview';
export const dynamic='force-dynamic';
export const metadata={title:'LevelUpOS | Government Contracting Agent'};
export default async function ContractsPage(){
 const auth=await getAuthenticatedUser();
 if(!auth)redirect('/login');
 if(await resolveAccessTierForUser(auth.user,auth.supabase)!=='full')redirect('/upgrade?app=levelupos');
 let result:Awaited<ReturnType<typeof readContracts>>|null=null;
 try{result=await readContracts(auth.supabase,auth.user.id);}catch{/* explicit unavailable state */}
 const run=result?.latest,summary=result?summarizeContracts(result.opportunities,run??null,result.total):null;
 return <main className="mx-auto min-h-dvh max-w-5xl px-4 py-6 text-slate-900 dark:text-slate-100 sm:px-6">
 <nav className="mb-5 flex flex-wrap gap-4 text-sm font-medium" aria-label="Contracting navigation"><Link href="/dashboard" className="hover:underline">← Dashboard</Link><Link href="/levelupos" className="hover:underline">LevelUpOS</Link><Link href="/levelupos/context" className="hover:underline">Agent context</Link><Link href="/levelupos/contracts" className="hover:underline">Refresh</Link></nav>
 <h1 className="text-3xl font-bold">Government Contracting Agent</h1>
 <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Daily research around 8 AM Eastern · opportunities ranked by technical fit and bid constraints.</p>
 <aside className="mt-4 rounded-xl border border-amber-500/50 bg-amber-500/5 p-4 text-sm"><strong>Ethics gate:</strong> Federal notices are research only. FAR <a className="underline" href="https://www.acquisition.gov/far/3.601" target="_blank" rel="noopener noreferrer">3.601</a> generally restricts awards to government employee-owned businesses. Obtain agency ethics guidance before pursuing any opportunity, including state/local or subcontract work. Saving never authorizes a bid or contact.</aside>
 {!result?<p role="status" className="mt-6 rounded-xl border border-slate-500/35 p-4">Contract feed unavailable. Refresh to retry.</p>:<>
 <section className="my-5 rounded-2xl border border-slate-500/35 p-4 sm:p-5" aria-label="Latest contract scan">
 <h2 className="text-lg font-bold">Latest research</h2><p className="mt-1 text-sm">{run?run.run_date+' · '+(run.status==='complete'?'Coverage complete as reported':run.status==='partial'?'Coverage incomplete':'Research unavailable'):'Waiting for first scan.'}</p>
 <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">{[['Needs review',summary?.reviewCount],['Research only',summary?.researchCount],['New this scan',run?.added],['Reviewed',run?.reviewed]].map(([label,value])=><div key={String(label)} className="rounded-xl bg-slate-500/10 p-3"><p className="text-xs">{label}</p><p className="text-2xl font-bold tabular-nums">{value??'—'}</p></div>)}</div>
 {run&&<p className="mt-3 text-sm">{run.coverage} · {run.rejected} rejected · {run.refreshed} refreshed.</p>}
 </section><ContractReview initial={result.opportunities} total={result.total}/></>}
 </main>;
}
