'use client';

import { useCallback, useEffect, useState } from 'react';
import { easternClock, type ResearchRunSummary } from '@/lib/levelupos/sales-research';

type State = {
    configured: boolean; enabled: boolean; scheduled: boolean; preview: boolean;
    databaseReady: boolean; target: number; runs: ResearchRunSummary[];
};
const endpoint = '/api/levelupos/sales/research';
const button = 'rounded-lg border border-slate-500/60 px-3 py-2 text-sm font-medium hover:border-amber-500 disabled:opacity-40';
const date = (value: string) => new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export default function ResearchPanel({ showToday, reload }: { showToday: () => void; reload: () => Promise<void> }) {
    const [state, setState] = useState<State | null>(null);
    const [message, setMessage] = useState('');
    const [pending, setPending] = useState(false);
    const refresh = useCallback(async () => {
        try {
            const response = await fetch(endpoint, { cache: 'no-store' });
            if (!response.ok) throw new Error('Research status unavailable.');
            setState(await response.json() as State);
        } catch { setMessage('Unable to load AI research status. Refresh to retry.'); }
    }, []);
    useEffect(() => {
        void refresh();
        const timer = window.setInterval(() => void refresh(), 30000);
        return () => window.clearInterval(timer);
    }, [refresh]);

    const latest = state?.runs[0];
    const today = easternClock(new Date()).date;
    const todayRun = latest?.run_date === today ? latest : null;
    const stale = latest?.status === 'running' && Date.now() - Date.parse(latest.started_at) > 10 * 60000;
    async function testResearch() {
        if (!state?.preview || !state.databaseReady || pending || todayRun) return;
        if (!window.confirm('Run one limited, billable AI research batch in the isolated preview database? This can take several minutes. It will not contact anyone. Save any unsaved prospect edits first.')) return;
        setPending(true); setMessage('Research in progress. You can keep this page open; the run is recorded in the database.');
        try {
            const response = await fetch(endpoint, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: '{}' });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || 'Preview research failed.');
            setMessage(data.skipped ? 'A run is already claimed today or preview research is disabled.' :
                'Preview test finished: ' + data.run.inserted_count + ' new qualified prospects. Nothing sent.');
            await reload();
        } catch (error) { setMessage(error instanceof Error ? error.message : 'Preview test failed.'); }
        finally { setPending(false); await refresh(); }
    }

    return <section className="my-6 rounded-2xl border border-amber-500/40 bg-amber-500/[0.035] p-4 sm:p-5" aria-label="Automatic AI lead research">
        <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
                <h2 className="text-xl font-bold">Daily AI lead research</h2>
                <p className="mt-1 text-sm text-slate-500">8 AM Eastern · Up to {latest?.mode === 'external' ? 100 : state?.target ?? 20} new law, HVAC and AEC prospects · You review and send.</p>
            </div>
            <span className={'rounded-full border px-3 py-1 text-xs font-semibold ' +
                (state?.scheduled && state.databaseReady ? 'border-green-500/50 text-green-700 dark:text-green-300' : 'border-amber-500/40')}>
                {!state ? 'Checking setup' : !state.databaseReady ? 'Database setup needed' :
                    state.scheduled ? 'Daily schedule enabled' : state.preview ? 'Preview test mode' : latest?.mode === 'external' ? 'ChatGPT research feed' : 'Native scheduler not configured'}
            </span>
        </div>
        {latest ? <>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {([['New leads', latest.inserted_count + '/' + latest.target_count], ['Candidates reviewed', latest.candidate_count],
                    ['Qualified rate', latest.candidate_count ? (100*latest.qualified_count/latest.candidate_count).toFixed(1)+'%' : '—'], ['Duplicates skipped', latest.duplicate_count]] as const).map(([label, value]) =>
                    <div key={label} className="rounded-xl border border-slate-500/30 p-3"><p className="text-xs text-slate-500">{label}</p><p className="mt-1 text-2xl font-bold tabular-nums">{value}</p></div>)}
            </div>
            <p className="mt-3 text-sm">
                {todayRun ? 'Today' : 'Latest run (' + latest.run_date + ')'} · {latest.mode === 'preview' ? 'Preview' : latest.mode === 'external' ? 'ChatGPT research task' : 'Scheduled'} ·
                {stale ? ' Interrupted or still running — no automatic paid retry' : ' ' + latest.status}
                {latest.finished_at && ' · Finished ' + date(latest.finished_at)}
            </p>
            <p className="mt-1 text-xs text-slate-500">{latest.rejected_count} rejected · {latest.qualified_count} qualified before duplicates</p>
            {latest.status === 'partial' && <p className="mt-1 text-sm">The agent returned fewer than the target rather than adding unqualified or duplicate leads.</p>}
            {latest.batches_failed > 0 && <p className="mt-1 text-sm text-amber-700 dark:text-amber-300">{latest.batches_failed}/{latest.batches_total} research batches failed; results may be incomplete.</p>}
            {latest.error_code === 'database_finalize_failed' && <p className="mt-1 text-sm text-amber-700 dark:text-amber-300">Database finalization could not be confirmed. Inspect the deployment logs before retrying.</p>}
            <details className="mt-3 text-sm">
                <summary className="cursor-pointer font-medium">Run history and usage</summary>
                <div className="mt-2 space-y-2">{state?.runs.map(run => <div key={run.id} className="rounded-lg border border-slate-500/30 p-2">
                    <p>{run.run_date} · {run.status} · {run.inserted_count}/{run.target_count} added</p>
                    <p className="text-xs text-slate-500">{run.qualified_count} qualifying candidate records before duplicate filtering{run.mode === 'external' ? ' · ChatGPT research task; API usage not tracked here' : ` · ${run.search_calls} observed web tool calls · ${run.input_tokens.toLocaleString()} input / ${run.output_tokens.toLocaleString()} output tokens (completed responses only)`}</p>
                </div>)}</div>
            </details>
        </> : <p className="mt-4 text-sm text-slate-500">{state?.databaseReady ? 'No AI research run recorded yet.' :
            'Apply the research database migrations and configure the account before the first run.'}</p>}
        <div className="mt-4 flex flex-wrap gap-2">
            <button className={button} type="button" onClick={showToday}>View today’s AI leads</button>
            <button className={button} type="button" onClick={() => void refresh()}>Refresh research status</button>
            {state?.preview && <button className="rounded-lg bg-amber-400 px-3 py-2 text-sm font-semibold text-slate-950 disabled:opacity-40" type="button"
                disabled={pending || !!todayRun || !state.databaseReady} onClick={() => void testResearch()}>
                {pending ? 'Researching…' : todayRun ? 'Preview test already claimed today' : 'Run one preview research test'}
            </button>}
        </div>
        {message && <p className="mt-3 text-sm" role="status">{message}</p>}

    </section>;
}

