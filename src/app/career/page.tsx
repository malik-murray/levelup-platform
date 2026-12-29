import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getAuthenticatedUser } from '@/lib/auth/getAuthenticatedUser';
import { resolveAccessTierForUser } from '@/lib/access/getUserAccess';
import { readCareerWatch } from '@/lib/levelupos/career-watch-server';
import { usajobsLink, type CareerWatch } from '@/lib/levelupos/career-watch';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'LevelUpOS | GS-13 OTW Career Agent' };
const panel = 'rounded-2xl border border-slate-500/35 p-4 sm:p-5';
const date = (value: string) => new Date(value).toLocaleString('en-US', { timeZone: 'America/New_York', dateStyle: 'medium', timeStyle: 'short' }) + ' ET';

export default async function CareerPage() {
    const auth = await getAuthenticatedUser();
    if (!auth) redirect('/login');
    if (await resolveAccessTierForUser(auth.user, auth.supabase) !== 'full') redirect('/upgrade?app=career');
    let watch: CareerWatch | null = null;
    try { watch = await readCareerWatch(auth.supabase, auth.user.id, 50); } catch { /* visible error below */ }
    const digest = watch?.latest;
    return <main className="mx-auto min-h-dvh max-w-5xl px-4 py-6 text-slate-900 dark:text-slate-100 sm:px-6">
        <nav aria-label="Career navigation" className="mb-5 flex flex-wrap gap-4 text-sm font-medium">
            <Link href="/dashboard" className="hover:underline">← Dashboard</Link>
            <Link href="/levelupos" className="hover:underline">LevelUpOS</Link>
            <Link href="/career" className="hover:underline">Refresh career report</Link>
            <Link href="/career/applications" className="rounded-lg bg-amber-400 px-3 py-2 font-semibold text-slate-950">My applications →</Link>
        </nav>
        <header className="mb-6">
            <h1 className="text-3xl font-bold">GS-13 OTW · Career Agent</h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">USAJOBS · Series 2210 and 0343 · GS-13 with GS-14/15 promotion potential · permanent · DC area or eligible remote.</p>
            <p className="mt-2 text-sm"><Link className="font-semibold underline" href="/career/applications">Track applications, referrals, interviews and follow-ups →</Link></p>
            <p className="mt-2 text-sm">ChatGPT job watch · Monday 8 AM Eastern. Research and application preparation only; nothing is submitted.</p>
        </header>
        {!watch ? <div role="status" className={panel}>Career watch unavailable. Refresh the page to retry.</div> : <>
            <section className={panel + ' mb-5'} aria-label="Latest job watch report">
                <h2 className="text-xl font-bold">Latest research</h2>
                {digest ? <>
                    <p className="mt-2 text-sm font-medium">{digest.runDate} · {digest.fullCoverage ? 'Coverage complete as reported' : 'Coverage incomplete'}{digest.checkedAt && ' · Checked ' + date(digest.checkedAt)}</p>
                    <div className="mt-4 grid grid-cols-3 gap-3">
                        {([['New matches', digest.newMatches], ['Reviewed', digest.reviewed], ['Unresolved', digest.unresolved.length]] as const).map(([label,value]) =>
                            <div key={label} className="rounded-xl bg-slate-500/10 p-3"><p className="text-xs">{label}</p><p className="text-xl font-bold tabular-nums">{value ?? '—'}</p></div>)}
                    </div>
                    <p className="mt-3 text-sm whitespace-pre-wrap">{digest.coverage || 'Coverage detail not supplied.'}</p>
                    {digest.status === 'no_matches' && <p className="mt-2 text-sm font-medium">No new qualifying GS-13 OTW opportunities in this run.</p>}
                </> : <p className="mt-2 text-sm text-slate-500">Waiting for the first connected scan. An empty report does not mean no qualifying vacancies exist.</p>}
            </section>
            <section className={panel + ' mb-5'} aria-label="Current tracked opportunities">
                <h2 className="text-xl font-bold">Open tracked opportunities ({watch.total})</h2>
                <p className="mt-1 text-sm text-slate-500">Previously verified as a qualifying position; check the official announcement before applying.</p>
                {watch.jobs.length === 0 ? <p className="mt-3 text-sm">No qualifying open positions have been delivered to the app yet.</p> :
                    <div className="mt-3 space-y-3">{watch.jobs.map(job => <article key={job.control} className="rounded-xl border border-slate-500/30 p-4">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                            <div><h3 className="font-bold">{job.title}</h3><p className="text-sm">{job.agency} · {job.series} · {job.ladder}</p></div>
                            <span className="rounded-full border border-amber-500/50 px-3 py-1 text-sm font-semibold">{job.score === null ? 'Not scored' : job.score + '/100'}</span>
                        </div>
                        <p className="mt-2 text-sm">{job.location} · Closes {date(job.deadline)}</p>
<details className="my-3"><summary className="cursor-pointer py-2 text-sm font-semibold">Application details</summary>
                        <p className="mt-1 text-xs text-slate-500">{job.announcement || job.control} · {job.hiringPath || 'Hiring path described in official listing'}</p>
                        <p className="mt-3 text-sm font-semibold">{[job.recommendation, job.eligibility, job.competitiveness].filter(Boolean).join(' · ') || 'Review assessment'}</p>
                        <p className="mt-1 text-sm">{job.reason}</p>
                        {job.blockers && <p className="mt-2 text-sm"><strong>Verify:</strong> {job.blockers}</p>}
                        <p className="mt-2 text-sm"><strong>Application preparation:</strong> {job.packageStatus || 'Not verified. Review the latest ChatGPT job-watch report.'}</p>
</details>
                        <a href={usajobsLink(job.control)!} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex rounded-lg bg-amber-400 px-3 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-300">Open official announcement ↗</a>
                        <Link href={'/career/applications?job='+job.control} className="ml-2 mt-3 inline-flex rounded-lg border border-slate-500/40 px-3 py-2 text-sm font-semibold">Track application</Link>
                    </article>)}</div>}
                {watch.total > watch.jobs.length && <p className="mt-2 text-xs text-slate-500">Showing up to 50 current records.</p>}
            </section>
            <section className={panel} aria-label="Verification required">
                <h2 className="text-xl font-bold">Verification required</h2>
                {digest?.unresolved.length ? <ul className="mt-3 divide-y divide-slate-500/20">{digest.unresolved.map(item => <li key={item.control} className="py-3">
                    <a href={usajobsLink(item.control)!} target="_blank" rel="noopener noreferrer" className="font-semibold text-amber-700 hover:underline dark:text-amber-300">{item.title} ↗</a>
                    <p className="mt-1 text-sm">{item.unresolved}</p>
                </li>)}</ul> : <p className="mt-2 text-sm text-slate-500">{digest ? 'No unresolved candidates were reported in the latest scan.' : 'No connected report yet.'}</p>}
            </section>
        </>}
    </main>;
}


