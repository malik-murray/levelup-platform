'use client';

import { useState } from 'react';
import { servicePackages, packageFor, discoveryQuestions, objectionResponses, newDealPlan,
    dealStage, proposalReady, roi, dollars, proposalText, type DealPlan, type PackageId, type Prospect, type Action,
} from '@/lib/levelupos/sales';

const panel = 'rounded-2xl border border-slate-500/30 bg-slate-500/[0.035] p-4 sm:p-5';
const field = 'mt-1 w-full rounded-lg border border-slate-500/60 bg-transparent px-3 py-2 text-sm';
const outline = 'rounded-lg border border-slate-500/60 px-3 py-2 text-sm font-medium hover:border-amber-500 focus-visible:outline-2 focus-visible:outline-amber-500 disabled:cursor-not-allowed disabled:opacity-40';
const primary = 'rounded-lg bg-amber-400 px-3 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-300 focus-visible:outline-2 focus-visible:outline-amber-500 disabled:cursor-not-allowed disabled:opacity-40';

export function SalesPlaybookPanel() {
    return <section className="mt-5 space-y-4" aria-label="Sales playbook and service packages">
        <header>
            <h2 className="text-2xl font-bold">Playbook &amp; packages</h2>
            <p className="mt-1 text-sm text-slate-500">Start with law, HVAC or AEC businesses and close a measurable pilot. Suggested pricing to validate on discovery.</p>
        </header>
        <div className="grid gap-3 md:grid-cols-3">
            {servicePackages.map(p => <article key={p.id} className={`${panel} ${p.id === 'growth' ? 'border-amber-500/70' : ''}`}>
                <h3 className="font-semibold">{p.name}</h3>
                <p className="mt-3 text-2xl font-bold tabular-nums">{dollars(p.setup)} <span className="text-sm font-normal">setup</span></p>
                <p className="text-sm font-medium">{dollars(p.monthly)}/mo support · {p.timeline}</p>
                <p className="mt-3 text-sm">{p.scope}</p>
                <p className="mt-2 text-sm text-slate-500">{p.support}</p>
            </article>)}
        </div>
        <p className="text-xs text-slate-500">Suggested 50% kickoff / 50% acceptance. Delivery after scope, access, deposit and test data. Client licenses, usage, taxes and out-of-scope work are separately quoted. No legal judgments, production case data or unsupported integrations.</p>
        <div className="grid gap-3 lg:grid-cols-2">
            <details className={panel}>
                <summary className="cursor-pointer font-semibold">Qualify and prioritize</summary>
                <ul className="mt-3 list-disc space-y-2 pl-5 text-sm">
                    <li>Target partner-led firms of roughly 2–30 attorneys; managing partner, intake lead or office manager.</li>
<li>HVAC · Ask dispatch managers about unbooked calls and estimate follow-up.</li><li>AEC · Ask proposal leads about bid intake, document collection and deadlines.</li>
                    <li>Verify an active hiring, workflow or growth signal. Confirm the buyer and contact route. A hiring signal is not proof of buying intent.</li>
                    <li>Review follow-ups due first, then up to 20 qualified prospects daily. Do not contact opted-out firms.</li>
                </ul>
            </details>
            <details className={panel}>
                <summary className="cursor-pointer font-semibold">Outreach and follow-up</summary>
                <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm">
                    <li>First touch: reference verified evidence; ask for a free 20-minute assessment.</li>
                    <li>Days 4 and 8: ask about relevance, then offer one measurable pilot.</li>
                    <li>Days 12 and 18: identify the owner, then politely close the loop.</li>
                    <li>At least 3 days between touches. Save, approve, contact manually and log the actual touch. Pause on reply.</li>
                </ol>
            </details>
            <details className={panel}>
                <summary className="cursor-pointer font-semibold">20-minute discovery</summary>
                <ul className="mt-3 list-disc space-y-2 pl-5 text-sm">{discoveryQuestions.map(q => <li key={q}>{q}</li>)}</ul>
            </details>
            <details className={panel}>
                <summary className="cursor-pointer font-semibold">Objections and closing</summary>
                <dl className="mt-3 space-y-3 text-sm">{objectionResponses.map(([q,a]) => <div key={q}><dt className="font-semibold">{q}</dt><dd>{a}</dd></div>)}</dl>
                <p className="mt-3 text-sm">Confirm scope, buyer, a decision date and next action. Mark won only after a signed agreement; record cash separately from quotes.</p>
            </details>
            <details className={panel}>
                <summary className="cursor-pointer font-semibold">Pricing and capacity</summary>
                <p className="mt-3 text-sm">Validate hours, direct software costs, QA and contingency. Start with one implementation at a time; quote all scope changes. At an assumed $75/hr and 12/25/50 delivery hours plus $150/$300/$600 direct cost, illustrative implementation contributions are $1,450 / $2,825 / $5,650, before overhead and tax. These are planning assumptions, not actual margins.</p>
            </details>
            <details className={panel}>
                <summary className="cursor-pointer font-semibold">Weekly review</summary>
                <p className="mt-3 text-sm">Track recorded contacts, replies, calls, proposals, signed wins, and collected cash separately. Evaluate conversion by cohort and update offers using actual results. Avoid guaranteeing recovered labor value as cash savings.</p>
            </details>
        </div>
    </section>;
}

export function DealWorkspace({ lead, busy, disabled, update, announce }: {
    lead: Prospect; busy: boolean; disabled: boolean; update: (action: Action) => Promise<void>; announce: (message: string) => void;
}) {
    const saved = lead.deal_plan;
    const [plan, setPlan] = useState<DealPlan>(() => saved ? { ...saved } : newDealPlan());
    const editable = dealStage(lead.stage);
    const dirty = !saved || JSON.stringify(plan) !== JSON.stringify(saved);
    const blocked = busy || disabled || !editable;
    const result = roi(plan);
    const baselineKnown = plan.weekly_hours > 0 && plan.hourly_cost > 0;
    const patch = (changes: Partial<DealPlan>) => setPlan(p => ({ ...p, ...changes, approved_at: null, approved_text: null }));
    const choose = (id: PackageId) => {
        const defaults = newDealPlan(id);
        const oldPackage = packageFor(plan.package_id);
        patch({ package_id: id, setup: defaults.setup, monthly: defaults.monthly, timeline: defaults.timeline,
            scope: plan.scope === oldPackage.scope || !plan.scope ? defaults.scope : plan.scope });
    };
    async function copyProposal() {
        if (!saved?.approved_at || !saved.approved_text || dirty || !editable) return;
        try { await navigator.clipboard.writeText(saved.approved_text); announce('Approved proposal copied. Nothing has been sent.'); }
        catch { announce('Clipboard unavailable; select the approved proposal text manually.'); }
    }
    if (!editable && !saved) return null;
    const numericFields = [
        ['setup', 'One-time fee ($)', 0, 1000000], ['monthly', 'Monthly care ($)', 0, 100000], ['other_annual_cost', 'Other annual cost ($)', 0, 1000000],
        ['weekly_hours', 'Hours recoverable/week', 0, 500], ['hourly_cost', 'Loaded hourly cost ($)', 0, 1000],
        ['weeks', 'Working weeks/year', 1, 52], ['realization', 'Value realized (%)', 0, 100],
    ] as const;
    const textFields = [
        ['problem','Confirmed process / problem',1000], ['buyer','Decision-maker / sponsor',180],
        ['success','Measurable acceptance criterion',700], ['scope','Scope to propose',2000],
        ['timeline','Delivery estimate',160], ['next_action','Agreed next action / decision date',500],
    ] as const;
    return <details className="mt-5 rounded-xl border border-amber-500/40 p-3" open={lead.stage === 'discovery' || lead.stage === 'proposal' || undefined}>
        <summary className="cursor-pointer font-semibold">Discovery &amp; proposal {saved?.approved_at ? '· Approved' : saved ? '· Saved' : ''}</summary>
        <p className="mt-2 text-xs text-slate-500">Record confirmed business process details, not confidential client or matter information. Planning is private; proposals require explicit approval and manual sending.</p>
        {!editable && <p className="mt-2 text-sm">Closed deal — saved terms are read-only.</p>}
        {editable && <details className="mt-3 rounded-lg border border-slate-500/30 p-2 text-sm">
            <summary className="cursor-pointer font-medium">Discovery questions</summary>
            <ul className="mt-2 list-disc space-y-1 pl-5">{discoveryQuestions.map(question => <li key={question}>{question}</li>)}</ul>
        </details>}
        <label className="mt-3 block text-sm">Service package<select className={field} value={plan.package_id} onChange={e => choose(e.target.value as PackageId)} disabled={blocked}>
            {servicePackages.map(p => <option key={p.id} value={p.id}>{p.name} · {dollars(p.setup)} + {dollars(p.monthly)}/mo</option>)}
        </select></label>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {textFields.map(([key,label,max]) => <label key={key} className={`text-sm ${key === 'scope' ? 'sm:col-span-2' : ''}`}>{label}
                <textarea className={field} rows={key === 'scope' ? 3 : 2} maxLength={max} value={plan[key]} onChange={e => patch({ [key]: e.target.value })} disabled={blocked}/>
            </label>)}
        </div>
        <h3 className="mt-4 font-semibold">Quote and ROI scenario</h3>
        <div className="mt-2 grid grid-cols-2 gap-3">
            {numericFields.map(([key,label,min,max]) => <label className="text-sm" key={key}>{label}
                <input className={field} type="number" min={min} max={max} step={['setup','monthly','other_annual_cost'].includes(key) ? 1 : 'any'} value={plan[key]} disabled={blocked}
                    onChange={e => { const n = e.target.valueAsNumber; if (Number.isFinite(n)) patch({ [key]: Math.max(min, Math.min(max, ['setup','monthly','other_annual_cost'].includes(key) ? Math.round(n) : n)) }); }}/>
            </label>)}
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-2 rounded-lg bg-slate-500/10 p-3 text-sm">
            <div><dt className="text-xs text-slate-500">First-year cost</dt><dd className="font-semibold">{dollars(result.firstYear)}</dd></div>
            <div><dt className="text-xs text-slate-500">Recovered capacity value</dt><dd className="font-semibold">{baselineKnown ? dollars(result.annual) : 'Not estimated'}</dd></div>
            <div><dt className="text-xs text-slate-500">Net annual value</dt><dd className="font-semibold">{baselineKnown ? dollars(result.net) : '—'}</dd></div>
            <div><dt className="text-xs text-slate-500">Illustrative ROI</dt><dd className="font-semibold">{!baselineKnown || result.returnPct === null ? '—' : result.returnPct.toFixed(0) + '%'}</dd></div>
            <div><dt className="text-xs text-slate-500">Payback</dt><dd className="font-semibold">{!baselineKnown ? '—' : result.payback === null ? 'Not achieved' : result.payback.toFixed(1) + ' mo'}</dd></div>
        </dl>
        <p className="mt-2 text-xs text-slate-500">Value = hours × rate × weeks × realization. No guaranteed cash savings. Payback assumes evenly distributed benefits and ongoing costs. Confirm actual cost inputs before quoting.</p>
        {editable && <div className="mt-3 flex flex-wrap gap-2">
            <button className={outline} disabled={blocked || !dirty} type="button" onClick={() => void update({ kind: 'save_deal', plan })}>Save plan</button>
            {dirty && saved && <button className={outline} type="button" disabled={blocked} onClick={() => setPlan({ ...saved })}>Discard edits</button>}
            <button className={primary} type="button" disabled={blocked || dirty || !!saved?.approved_at || !proposalReady(plan)} onClick={() => void update({ kind: 'approve_deal' })}>Approve saved proposal</button>
            <button className={outline} type="button" disabled={blocked || dirty || !saved?.approved_at || !saved.approved_text} onClick={() => void copyProposal()}>Copy approved proposal</button>
        </div>}
        <p className="mt-2 text-xs text-slate-500">{dirty && editable ? 'Unsaved changes. Save before switching prospects; approval resets when a plan is edited.' : saved?.approved_at ? 'Saved proposal approved. No message sent.' : 'Not approved. Complete all business fields before approving.'}</p>
        {(editable || saved) && <details className="mt-3 rounded-lg border border-slate-500/30 p-2 text-sm">
            <summary className="cursor-pointer font-medium">{saved?.approved_at && !dirty ? 'Approved proposal' : 'Proposal preview (not approved)'}</summary>
            <p className="mt-2 whitespace-pre-wrap break-words">{saved?.approved_at && !dirty && saved.approved_text ? saved.approved_text : proposalText(lead.title, plan)}</p>
        </details>}
    </details>;
}


