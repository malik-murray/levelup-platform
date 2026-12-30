'use client';

import { useEffect, useState } from 'react';
import type { Prospect } from '@/lib/levelupos/sales';
import { dayOffset, firstClientProgress, preparation, salesClock, type PrepId, type PreparationState } from '@/lib/levelupos/sales-plan';

const endpoint = '/api/levelupos/sales/plan';
const card = 'rounded-xl border border-slate-500/25 p-4';
type SavedPlan = { day: string; tasks: PreparationState; paidClients: string[]; history: Record<string, number> };
type Props = { leads: Prospect[]; total: number; loaded: boolean; now: number; openPipeline: () => void };

export default function FirstClientPlan({ leads, total, loaded, now, openPipeline }: Props) {
  const clock = salesClock(new Date(now));
  const [plan, setPlan] = useState<SavedPlan | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    setPlan(null);
    fetch(endpoint, { cache: 'no-store', signal: controller.signal })
      .then(async res => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not load preparation.');
        if (!controller.signal.aborted) setPlan(data);
      })
      .catch(err => { if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Could not load preparation.'); });
    return () => controller.abort();
  }, [clock.day, retry]);

  async function toggle(task: PrepId, done: boolean) {
    if (!plan || plan.day !== clock.day || saving) return;
    setSaving(true);
    setError('');
    try {
      const res = await fetch(endpoint, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ day: plan.day, task, done }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save preparation.');
      setPlan(previous => previous && previous.day === data.day
        ? { ...previous, tasks: { ...previous.tasks, [task]: done } } : previous);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save preparation.');
    } finally { setSaving(false); }
  }

  async function confirmPayment(prospectId: string, confirmed: boolean) {
    if (!plan || saving) return;
    setSaving(true);
    setError('');
    try {
      const res = await fetch(endpoint, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'payment', prospectId, confirmed }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not confirm client.');
      setPlan(previous => previous ? {
        ...previous, paidClients: confirmed ? [...new Set([...previous.paidClients, prospectId])] :
          previous.paidClients.filter(id => id !== prospectId),
      } : previous);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not confirm client.');
    } finally { setSaving(false); }
  }
  const paidCount = plan?.paidClients.length ?? 0;
  const progress = firstClientProgress(leads, clock.day);
  const ready = plan?.day === clock.day;
  const completed = ready ? preparation.filter(task => plan.tasks[task.id]).length : 0;
  const amount = (n: number) => loaded ? n : '—';
  return (
    <section className="space-y-4" aria-label="Daily sales plan">
      <div className={card + ' space-y-3'}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold">Road to first client</h2>
          <span className="text-sm text-slate-500">{clock.day} · ET</span>
        </div>
        <p className="text-2xl font-bold">{paidCount ? 'First paying client confirmed' : 'Land your first paying client'}</p>
        <div className="h-2 rounded-full bg-slate-500/15" role="progressbar" aria-label="First paying client goal" aria-valuemin={0} aria-valuemax={1} aria-valuenow={paidCount ? 1 : 0}>
          <div className="h-full rounded-full bg-emerald-500" style={{ width: paidCount ? '100%' : '0%' }} />
        </div>
        <p className="text-sm">{plan ? Math.min(paidCount, 1) : '—'} / 1 paying client confirmed · {amount(progress.won)} CRM wins. Free founding projects are not paid revenue.</p>
        {leads.filter(lead => lead.stage === 'won').map(lead => (
          <label key={lead.id} className="flex items-center gap-3 text-sm">
            <input type="checkbox" className="h-5 w-5 shrink-0 accent-amber-500" checked={!!plan?.paidClients.includes(lead.id)} disabled={!plan || saving} onChange={event => void confirmPayment(lead.id, event.target.checked)} />
            <span>{lead.title}: signed agreement and payment received</span>
          </label>
        ))}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {([['Contacted', progress.contacted], ['Replies', progress.replies], ['Discovery', progress.discovery], ['Open proposals', progress.proposals]] as const).map(([label, value]) => (
            <div key={label} className="rounded-lg bg-slate-500/5 p-3">
              <p className="text-xs opacity-75">{label}</p><p className="text-xl font-semibold tabular-nums">{amount(value)}</p>
            </div>
          ))}
        </div>
        <p className="text-sm opacity-75">CRM reply rate: {loaded && progress.replyRate !== null ? (progress.replyRate * 100).toFixed(1) + '%' : '—'}</p>
        {loaded && leads.length < total && <p className="text-sm text-amber-700 dark:text-amber-300">Partial CRM totals ({leads.length}/{total} prospects loaded). Load more in Pipeline for complete totals.</p>}
      </div>
      <div className={card}>
        <h2 className="font-semibold">{clock.outreachWindow ? 'Daytime sales window' : 'Preparation window · no outreach'}</h2>
        <p className="mt-1 text-sm opacity-80">{clock.outreachWindow ? 'Review replies and follow-ups first, then work the approved queue. Send manually only.' : 'Prepare drafts, research and demos now. Contact prospects during their local business hours; account for holidays.'}</p>
        <div className="mt-4 flex items-center justify-between gap-2">
          <h3 className="font-semibold">Preparation checklist</h3>
          <span className="text-sm tabular-nums">{ready ? completed : '—'}/{preparation.length}</span>
        </div>
        <div className="mt-3 divide-y divide-slate-500/15">
          {preparation.map(task => (
            <label key={task.id} className="flex min-h-12 items-center gap-3 py-3 text-sm">
              <input type="checkbox" className="h-5 w-5 shrink-0 accent-amber-500" checked={ready && !!plan.tasks[task.id]} disabled={!ready || saving} onChange={event => void toggle(task.id, event.target.checked)} />
              <span className="flex-1">{task.label}</span><span className="shrink-0 text-xs opacity-70">{task.minutes} min</span>
            </label>
          ))}
        </div>
        {!ready && !error && <p className="text-sm" role="status">Loading saved preparation…</p>}
        {error && <div className="mt-2 text-sm" role="alert">{error} <button type="button" className="underline" onClick={() => setRetry(n => n + 1)}>Retry</button></div>}
      </div>
      <div className={card}>
        <h2 className="font-semibold">Daily outreach scorecard</h2>
        <p className="mt-1 text-sm opacity-75">Starter weekday targets; email in 20-person batches, scaling toward 100 only as quality and deliverability allow. Existing manual send controls still apply.</p>
        <div className="mt-3 space-y-3">
          {([['Emails', progress.email, 20], ['LinkedIn touches', progress.linkedin, 10], ['Phone touches', progress.phone, 5]] as const).map(([label, value, target]) => (
            <div key={label}>
              <div className="flex justify-between gap-2 text-sm"><span>{label}</span><span className="tabular-nums">{amount(value)}{clock.weekday ? ' / ' + target : ' · no target'}</span></div>
              <div className="mt-1 h-1.5 rounded-full bg-slate-500/15"><div className="h-full rounded-full bg-amber-400" style={{ width: (clock.weekday ? Math.min(100, value / target * 100) : 0) + '%' }} /></div>
            </div>
          ))}
          <div className="grid grid-cols-3 gap-2 text-sm">
            <div>Follow-ups<br/><strong>{amount(progress.followups)}</strong></div>
            <div>Replies today<br/><strong>{amount(progress.repliesToday)}</strong></div>
            <div>Discovery today<br/><strong>{amount(progress.discoveryToday)}</strong></div>
          </div>
        </div>
        <button type="button" className="mt-4 min-h-11 rounded-lg bg-amber-400 px-4 py-2 text-sm font-semibold text-slate-950" onClick={openPipeline}>{clock.outreachWindow ? 'Open outreach queue' : 'Open pipeline to prepare drafts'}</button>
      </div>
      <details className={card}>
        <summary className="cursor-pointer font-semibold">Last 7 days</summary>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead><tr><th scope="col">ET date</th><th scope="col">Prep</th><th scope="col">Email</th><th scope="col">LinkedIn</th><th scope="col">Phone</th><th scope="col">Replies</th></tr></thead>
            <tbody>
              {Array.from({ length: 7 }, (_, index) => dayOffset(clock.day, -index)).map(day => {
                const daily = firstClientProgress(leads, day);
                return <tr key={day} className="border-t border-slate-500/15 tabular-nums">
                  <th scope="row" className="py-2 pr-2 font-normal">{day.slice(5)}</th>
                  <td>{plan ? (day === clock.day ? completed : (plan.history[day] ?? 0)) + '/5' : '—'}</td>
                  <td>{amount(daily.email)}</td><td>{amount(daily.linkedin)}</td><td>{amount(daily.phone)}</td><td>{amount(daily.repliesToday)}</td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
