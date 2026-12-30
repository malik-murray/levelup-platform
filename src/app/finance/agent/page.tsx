import Link from 'next/link';
import PaycheckPlanner from './PaycheckPlanner';
import {ReviewPreview} from '../review/ReviewPanel';
import { redirect } from 'next/navigation';
import { getAuthenticatedUser } from '@/lib/auth/getAuthenticatedUser';
import { resolveAccessTierForUser } from '@/lib/access/getUserAccess';
import { readFinanceReports } from '@/lib/levelupos/finance-agent-server';
import { financeDate, financeMoney, financeDelta, financeChangeLabel, type FinanceReport } from '@/lib/levelupos/finance-agent';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'LevelUpOS | Personal Finance Agent' };
const panel = 'rounded-2xl border border-slate-500/35 p-4 sm:p-5';
const muted = 'text-sm text-slate-500 dark:text-slate-400';
const statusLabel = (report: FinanceReport) => report.status === 'complete' ? 'Coverage complete as reported' : report.status === 'partial' ? 'Partial coverage · review limitations' : 'Data unavailable';
const deltaMoney = (a: number | null, b: number | null) => {
    const delta = financeDelta(a,b);
    return delta ? (delta.change > 0 ? '+' : '') + financeMoney(delta.change,2) : '—';
};
function Report({ report }: { report: FinanceReport }) {
    return <>
        <p className="mt-2 text-sm">{financeDate(report.reportDate)} · {statusLabel(report)}</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-slate-500/10 p-4">
                <p className={muted}>Tracked net worth</p>
                <p className="mt-1 text-2xl font-bold tabular-nums">{financeMoney(report.netWorth,2)}</p>
                <p className={muted}>{report.netWorthAsOf ? 'As of ' + financeDate(report.netWorthAsOf) : 'Not reported'}</p>
            </div>
            <div className="rounded-xl bg-slate-500/10 p-4">
                <p className={muted}>Month-to-date posted spending</p>
                <p className="mt-1 text-2xl font-bold tabular-nums">{financeMoney(report.currentSpending,2)}</p>
                <p className={muted}>{report.spendingThrough ? 'Through ' + financeDate(report.spendingThrough) : 'Not reported'}</p>
            </div>
            <div className="rounded-xl bg-slate-500/10 p-4">
                <p className={muted}>Comparable prior period</p>
                <p className="mt-1 text-2xl font-bold tabular-nums">{financeMoney(report.priorSpending,2)}</p>
                <p className={muted}>{report.comparisonThrough ? 'Through ' + financeDate(report.comparisonThrough) : 'Not reported'}</p>
                {report.priorSpending !== null && <p className="mt-2 text-sm font-medium">{financeChangeLabel(report.currentSpending,report.priorSpending)}</p>}
            </div>
        </div>
        <p className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-sm"><strong>Data scope:</strong> {report.coverage}</p>
        {report.categories.length > 0 && <details className="mt-5">
<summary className="cursor-pointer font-semibold">Spending by category</summary>
            <div className="mt-2 overflow-x-auto">
                <table className="w-full min-w-[450px] text-sm tabular-nums">
                    <thead className="text-left text-slate-500 dark:text-slate-400"><tr><th className="p-2">Category</th><th className="p-2 text-right">This period</th><th className="p-2 text-right">Prior period</th><th className="p-2 text-right">Change</th></tr></thead>
                    <tbody className="divide-y divide-slate-500/20">{[...report.categories].sort((a,b)=>(b.current??-Infinity)-(a.current??-Infinity)).map((c,i)=><tr key={c.label+i}><td className="p-2 font-medium">{c.label}</td><td className="p-2 text-right">{financeMoney(c.current,2)}</td><td className="p-2 text-right">{financeMoney(c.prior,2)}</td><td className="p-2 text-right">{deltaMoney(c.current,c.prior)}</td></tr>)}</tbody>
                </table>
            </div>
            <p className={muted + ' mt-2'}>Category labels reflect the data source. Check miscategorized or ambiguous transactions before acting.</p>
        </details>}
        {report.actions.length > 0 && <div className="mt-5">
            <h3 className="font-semibold">Recommended actions to review</h3>
            <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm">{report.actions.map((action,i)=><li key={i}>{action}</li>)}</ol>
        </div>}
    </>;
}
export default async function FinanceAgentPage() {
    const auth = await getAuthenticatedUser();
    if (!auth) redirect('/login');
    if (await resolveAccessTierForUser(auth.user, auth.supabase) !== 'full') redirect('/upgrade?app=finance');
    let reports: FinanceReport[] | null = null;
    try { reports = await readFinanceReports(auth.supabase,auth.user.id); } catch { /* show safe error */ }
    const latest = reports?.[0];
    return <main className="mx-auto max-w-5xl space-y-5 px-2 py-4 text-slate-900 dark:text-slate-100 sm:px-4">
        <nav aria-label="Finance agent navigation" className="flex flex-wrap gap-4 text-sm font-medium"><Link href="/dashboard" className="hover:underline">← Dashboard</Link><Link href="/finance" className="hover:underline">Finance Tracker</Link><Link href="/finance/agent" className="hover:underline">Refresh report</Link></nav>
        <header>
            <h1 className="text-3xl font-bold">Personal Finance Agent</h1>
            <p className={muted + ' mt-2'}>ChatGPT Finances · Private report snapshots, separate from your LevelUp transaction ledger.</p>
            <p className="mt-2 text-sm">Daily read-only analysis plus a live review inbox for your LevelUp ledger. No bank payments, transfers or trades are made.</p>
        </header>
        <PaycheckPlanner/>
        <ReviewPreview detailed/>
        <section className={panel} aria-label="Latest personal finance report">
            <h2 className="text-xl font-bold">Latest finance report</h2>
            {reports === null ? <p role="status" className="mt-3 text-sm">Finance reports unavailable. Refresh to retry.</p> : latest ? <Report report={latest}/> : <p className={muted + ' mt-3'}>Waiting for the first connected finance report. No financial amounts are assumed.</p>}
        </section>
        {reports && reports.length > 1 && <details className={panel} aria-label="Report history">
<summary className="cursor-pointer font-semibold">Report history</summary>
            <div className="mt-3 divide-y divide-slate-500/20">{reports.slice(1).map(report => <details key={report.reportDate} className="py-3"><summary className="cursor-pointer font-semibold">{financeDate(report.reportDate)} · {statusLabel(report)}</summary><Report report={report}/></details>)}</div>
            <p className={muted + ' mt-2'}>Showing up to 12 most recent dated reports.</p>
        </details>}
    </main>;
}


