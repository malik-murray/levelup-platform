'use client';

import Link from 'next/link';
import { useState } from 'react';
import { canApprove, categories, editDraft, exportPacket, parseReport, startDraft, type Draft, type Opportunity } from './review';

const samples: Opportunity[] = [
    { id: 'demo-benefit', rank: 1, category: 'benefits', title: 'Food assistance screening', fit: 'Relevant', outlook: 'Eligibility unknown', reason: 'Mock example of a government benefit screening.', blocker: 'Confirm residency, household and program income rules.', source: 'https://www.usa.gov/food-help' },
    { id: 'demo-business', rank: 1, category: 'automation', title: 'Small-business counseling', fit: 'Strong', outlook: 'Appointment not confirmed', reason: 'Test a path for developing an automation consulting offer.', blocker: 'Check counselor availability and service area.', source: 'https://www.sba.gov/local-assistance' },
    { id: 'demo-hardware', rank: 1, category: 'hardware', title: 'University prototype partnership', fit: 'Strong', outlook: 'Selection unknown', reason: 'Example funding path for testing a wearable prototype.', blocker: 'Verify the required partner and company contribution.', source: 'https://mips.umd.edu/mips-apply' },
    { id: 'demo-school', rank: 1, category: 'education', title: 'Electronics training scholarship', fit: 'Moderate', outlook: 'Award eligibility unknown', reason: 'Technical coursework could help with wearable prototyping.', blocker: 'Verify enrollment and what the scholarship covers.', source: 'https://www.usa.gov/financial-aid' },
    { id: 'demo-other', rank: 1, category: 'other', title: 'Unclaimed property screening', fit: 'Possible', outlook: 'No match verified', reason: 'Find official state search resources without paying a finder.', blocker: 'Confirm a matching record privately before starting a claim.', source: 'https://www.usa.gov/unclaimed-money' },
    { id: 'demo-prospect', rank: 1, category: 'prospects', title: 'Sample Family Law Firm (fictional)', fit: 'Strong workflow fit', outlook: 'Buying interest unknown', reason: 'Example: a public job description mentions an intake handoff.', blocker: 'Verify who owns callbacks and whether the current tools handle them.', source: 'https://example.com', recipient: 'Fictional intake team', channel: 'Business email' },
];

const outline = 'rounded-lg border border-slate-500/60 px-4 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-amber-500 disabled:opacity-50';
const field = 'mt-1 w-full rounded-lg border border-slate-500/60 bg-transparent px-3 py-2';
const card = 'rounded-2xl border border-slate-500/40 p-5';

export default function Opportunities() {
    const [items, setItems] = useState(samples);
    const [demo, setDemo] = useState(true);
    const [active, setActive] = useState<Opportunity['category']>('benefits');
    const [selected, setSelected] = useState<string[]>([]);
    const [drafts, setDrafts] = useState<Record<string, Draft>>({});
    const [input, setInput] = useState('');
    const [status, setStatus] = useState('');
    const [error, setError] = useState('');

    function loadReport() {
        try {
            const { items: loaded, demo: sampleReport } = parseReport(input);
            setItems(loaded);
            setActive(loaded[0]?.category ?? 'benefits');
            setSelected([]);
            setDrafts({});
            setDemo(sampleReport);
            setInput('');
            setError('');
            setStatus(`Loaded ${loaded.length} items.`);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Invalid report.');
        }
    }

    function prepare() {
        const chosen = items.filter(item => selected.includes(item.id) && !drafts[item.id]);
        setDrafts(current => ({ ...current, ...Object.fromEntries(chosen.map(item => [item.id, startDraft(item)])) }));
        setSelected([]);
        setStatus(`Prepared ${chosen.length} editable starter ${chosen.length === 1 ? 'draft' : 'drafts'}.`);
    }

    function patch(id: string, value: Partial<Omit<Draft, 'approved'>>) {
        setDrafts(current => ({ ...current, [id]: editDraft(current[id], value) }));
    }

    function download(item: Opportunity, draft: Draft) {
        const url = URL.createObjectURL(new Blob([exportPacket(item, draft)], { type: 'text/plain' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = `${item.id}-review.txt`;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    const visible = items.filter(item => item.category === active);
    const ready = selected.filter(id => !drafts[id]).length;

    return <main className="mx-auto max-w-5xl px-5 py-24">
        <nav className="flex flex-wrap gap-4" aria-label="Opportunities navigation">
            <Link href="/levelupos" className="text-sm text-amber-700 dark:text-amber-300">← LevelUpOS</Link>
            <Link href="/levelupos/contracts" className="text-sm font-semibold text-amber-700 dark:text-amber-300">Live Government Contracting →</Link>
            <Link href="/levelupos/funding" className="text-sm font-semibold text-amber-700 dark:text-amber-300">Live Grants &amp; Funding →</Link>
            <Link href="/levelupos/sales" className="text-sm font-semibold text-amber-700 dark:text-amber-300">Sales Command Center →</Link>
        </nav>
        <header className="mb-7 mt-4">
            <p className="text-sm font-semibold uppercase tracking-widest text-amber-700 dark:text-amber-300">Review workspace</p>
            <h1 className="mt-2 text-4xl font-bold">Opportunities</h1>
            <p className="mt-2 max-w-2xl text-slate-600 dark:text-slate-300">Pick across categories, edit a starter draft, then approve that version for handoff. This page never submits applications or contacts prospects.</p>
        </header>
        <aside className="mb-6 rounded-xl border border-amber-500/50 p-4 text-sm">
            {demo ? 'Sample data only. ' : 'Manually imported report. '}
            The daily agent is not connected to this page. Drafts clear when you leave; download a copy before closing. Do not paste sensitive identifiers or documents.
        </aside>
        <details className={`mb-6 ${card}`}>
            <summary className="cursor-pointer font-semibold">Import a report (JSON)</summary>
            <p className="my-2 text-sm text-slate-600 dark:text-slate-300">Use the example to see the format. Loading replaces the current report and draft workspace.</p>
            <button type="button" className={outline} onClick={() => setInput(JSON.stringify({ demo: true, items: samples }, null, 2))}>Load example into editor</button>
            <label htmlFor="report-json" className="mt-3 block text-sm">Report JSON</label>
            <textarea id="report-json" className={field} rows={4} value={input} onChange={event => setInput(event.target.value)} />
            <button type="button" className={outline} disabled={!input.trim() || Object.keys(drafts).length > 0} onClick={loadReport}>Load report</button>
            {Object.keys(drafts).length > 0 && <p className="mt-2 text-sm">Download any drafts you want to keep, then reload this page before importing another report.</p>}
            {error && <p role="alert" className="mt-2 text-sm text-red-600 dark:text-red-300">{error}</p>}
        </details>
        <nav className="flex flex-wrap gap-2" aria-label="Opportunity categories">
            {categories.map(([key, label]) => <button key={key} type="button" aria-pressed={active === key}
                aria-controls="category-results" className={`${outline} ${active === key ? 'border-amber-500 bg-amber-400 text-slate-950' : ''}`}
                onClick={() => setActive(key)}>{label} <span className="ml-1 tabular-nums">{items.filter(item => item.category === key).length}</span></button>)}
        </nav>
        <section id="category-results" className="mt-6 space-y-3" aria-label={categories.find(([key]) => key === active)?.[1]}>
            {!visible.length && <p className={card}>No items in this category.</p>}
            {visible.map(item => <article key={item.id} className={card}>
                <label className="flex items-start gap-3 font-semibold">
                    <input className="mt-1 h-4 w-4 accent-amber-500" type="checkbox" checked={selected.includes(item.id)}
                        disabled={Boolean(drafts[item.id])}
                        onChange={event => setSelected(values => event.target.checked ? [...values, item.id] : values.filter(id => id !== item.id))} />
                    <span>{item.rank}. {item.title}{drafts[item.id] ? ' · Draft prepared' : ''}</span>
                </label>
                <p className="mt-2 text-sm"><strong>Fit:</strong> {item.fit} · <strong>Outlook:</strong> {item.outlook}</p>
                <p className="mt-2 text-sm">{item.reason}</p>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300"><strong>Check first:</strong> {item.blocker}</p>
                <div className="mt-2 flex flex-wrap gap-3 text-sm">
                    <a className="underline" href={item.source} target="_blank" rel="noreferrer">View source</a>
                    {item.deadline && <span>Deadline: {item.deadline}</span>}
                    {item.recipient && <span>Contact: {item.recipient}</span>}
                </div>
            </article>)}
        </section>
        <div className="my-5 flex flex-wrap items-center gap-3">
            <button className={outline} type="button" disabled={!ready} onClick={prepare}>Prepare {ready || ''} selected {ready === 1 ? 'draft' : 'drafts'}</button>
            <span className="text-sm" role="status">{status}</span>
        </div>
        {Object.keys(drafts).length > 0 && <section className="space-y-4" aria-label="Editable drafts">
            <h2 className="text-2xl font-bold">Review drafts</h2>
            {items.filter(item => drafts[item.id]).map(item => {
                const draft = drafts[item.id];
                return <article key={item.id} className={card}>
                    <h3 className="font-semibold">{item.title}</h3>
                    <p className="my-2 text-sm">{draft.approved ? 'Approved for handoff only. Any edit ends approval.' : 'Not approved. Complete the draft, destination and channel before approving.'}</p>
                    <div className="grid gap-3 sm:grid-cols-2">
                        <label className="text-sm">Destination<input className={field} value={draft.destination} onChange={e => patch(item.id, { destination: e.target.value })} /></label>
                        <label className="text-sm">Channel<input className={field} value={draft.channel} onChange={e => patch(item.id, { channel: e.target.value })} /></label>
                    </div>
                    <label className="mt-3 block text-sm">Attachments (names only)<input className={field} value={draft.attachments} onChange={e => patch(item.id, { attachments: e.target.value })} /></label>
                    <label className="mt-3 block text-sm">Draft<textarea className={field} rows={7} value={draft.body} onChange={e => patch(item.id, { body: e.target.value })} /></label>
                    <div className="mt-3 flex flex-wrap gap-2">
                        <button type="button" className={outline} disabled={demo || !canApprove(draft) || draft.approved}
                            onClick={() => setDrafts(current => ({ ...current, [item.id]: { ...current[item.id], approved: true } }))}>Approve this version for handoff</button>
                        <button type="button" className={outline} onClick={() => download(item, draft)}>Download review copy</button>
                    </div>
                    {demo && <p className="mt-2 text-xs">Approval is unavailable for sample items.</p>}
                </article>;
            })}
        </section>}
    </main>;
}
