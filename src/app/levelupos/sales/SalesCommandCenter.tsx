'use client';

import Link from 'next/link';
import {CHIEF_CHANGED,openChief} from '@/lib/levelupos/chief-client';
import ResearchPanel from './ResearchPanel';
import {GmailPanel,GmailLead,useGmail} from './GmailPanel';
import { SalesPlaybookPanel, DealWorkspace } from './SalesPlaybook';
import { easternClock } from '@/lib/levelupos/sales-research';
import { useCallback, useEffect, useState } from 'react';
import {
    canApprove, canWork, channels, followUpAt, initialDraft, metrics, nextStages, stageLabels, outreachStarter, dollars,
    type Action, type Draft, type Prospect, type Stage,
} from '@/lib/levelupos/sales';

const route = '/api/levelupos/sales';
const panel = 'rounded-2xl border border-slate-500/30 bg-slate-500/[0.035] p-4 sm:p-5';
const outline = 'rounded-lg border border-slate-500/60 px-3 py-2 text-sm font-medium hover:border-amber-500 focus-visible:outline-2 focus-visible:outline-amber-500 disabled:cursor-not-allowed disabled:opacity-40';
const primary = 'rounded-lg bg-amber-400 px-3 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-300 focus-visible:outline-2 focus-visible:outline-amber-500 disabled:cursor-not-allowed disabled:opacity-40';
const field = 'mt-1 w-full rounded-lg border border-slate-500/60 bg-transparent px-3 py-2 text-sm';
const filters = ['Today’s AI leads', 'New', 'Approval queue', 'Approved', 'Follow-ups due', 'Pipeline', 'Closed', 'All'] as const;
type Filter = typeof filters[number];
type Page = { leads: Prospect[]; total: number; pageSize: number };
const date = (value: string) => new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

async function request<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(path, { ...init, cache: 'no-store' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? 'Request failed.');
    return data as T;
}
function matches(lead: Prospect, filter: Filter, now: number) {
    const follow = followUpAt(lead);
    switch (filter) {
        case 'Today’s AI leads': return Boolean(lead.research_run_id && lead.research_evidence && Number.isFinite(Date.parse(lead.research_evidence.verified_at)) && easternClock(new Date(lead.research_evidence.verified_at)).date === easternClock(new Date(now)).date);
        case 'New': return lead.stage === 'new';
        case 'Approval queue': return canWork(lead) && !!lead.draft.body && !lead.approved_at;
        case 'Approved': return canWork(lead) && !!lead.approved_at;
        case 'Follow-ups due': return !!follow && Date.parse(follow) <= now;
        case 'Pipeline': return ['contacted', 'replied', 'discovery', 'proposal'].includes(lead.stage);
        case 'Closed': return ['won', 'lost', 'skipped', 'opt_out'].includes(lead.stage);
        case 'All': return true;
    }
}

function LeadReview({ lead, now, busy, update, announce, gmailConnected, send, refresh }: {
    lead: Prospect; now: number; busy: boolean; update: (action: Action) => Promise<void>; announce: (message: string) => void; gmailConnected:boolean; send:(id:string,version:number)=>Promise<void>; refresh:()=>Promise<void>;
}) {
    const [draft, setDraft] = useState<Draft>({ ...lead.draft });
    const [notes, setNotes] = useState(lead.notes);
    const dirty = JSON.stringify(draft) !== JSON.stringify(lead.draft);
    const next = followUpAt(lead);
    const due = lead.stage === 'new' || (next !== null && Date.parse(next) <= now);
    const working = canWork(lead);
    const canCopy = working && due && !dirty && !!lead.approved_at && canApprove(lead);
    const draftPatch = (patch: Partial<Draft>) => setDraft(value => ({ ...value, ...patch }));
    async function copy(value: string, label: string) {
        try { await navigator.clipboard.writeText(value); announce(`${label} copied. Nothing has been sent.`); }
        catch { announce('Clipboard unavailable. Select and copy the saved text manually.'); }
    }
    return <section className={panel} aria-label="Selected prospect">
        <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
                <p className="text-sm font-medium text-amber-700 dark:text-amber-300">Rank {lead.rank} · {lead.fit}</p>
                <h2 className="mt-1 break-words text-2xl font-bold">{lead.title}</h2>
                <p className="mt-1 text-sm text-slate-500">{lead.outlook}</p>
            </div>
            <span className="rounded-full border border-amber-500/50 px-3 py-1 text-xs font-semibold">{stageLabels[lead.stage]}</span>
        </div>
        <div className="mt-4 space-y-2 text-sm">
            <p className="whitespace-pre-wrap"><strong>Evidence and hypothesis:</strong> {lead.reason}</p>
            <p><strong>Verify before outreach:</strong> {lead.blocker}</p>
            <p><strong>Reported contact:</strong> {lead.recipient || 'Not supplied'}{lead.suggested_channel && ` · ${lead.suggested_channel}`}</p>
            <a className="font-medium underline decoration-amber-500" href={lead.source} target="_blank" rel="noreferrer">Open public source ↗</a>
        </div>
        {lead.research_evidence && <details className="mt-4 rounded-xl border border-amber-500/40 p-3 text-sm" open>
            <summary className="cursor-pointer font-semibold">AI research evidence · {lead.research_evidence.score}/10</summary>
            <p className="mt-2 text-xs text-slate-500">Checked {date(lead.research_evidence.verified_at)} · {lead.research_evidence.location} · {lead.research_evidence.practice}</p>
            <div className="mt-3 space-y-3">
                <div><a className="font-medium underline decoration-amber-500" href={lead.research_evidence.job.url} target="_blank" rel="noreferrer">Hiring: {lead.research_evidence.job.title} ↗</a>
                    <p>{lead.research_evidence.job.detail}</p><p>{lead.research_evidence.job.application}</p>
                    <p className="text-xs text-slate-500">{lead.research_evidence.job.posted_date ? 'Posted ' + lead.research_evidence.job.posted_date : 'Original posting date not shown'}</p></div>
                <div><a className="font-medium underline decoration-amber-500" href={lead.research_evidence.team.url} target="_blank" rel="noreferrer">Firm size: {lead.research_evidence.team.count} {lead.research_evidence.team.count_type} ↗</a>
                    <p>{lead.research_evidence.team.detail}</p></div>
                <div><a className="font-medium underline decoration-amber-500" href={lead.research_evidence.contact.url} target="_blank" rel="noreferrer">Public contact: {lead.research_evidence.contact.buyer} ↗</a>
                    <p>{lead.research_evidence.contact.detail}</p></div>
                {lead.research_evidence.software && <div><a className="font-medium underline decoration-amber-500" href={lead.research_evidence.software.url} target="_blank" rel="noreferrer">Software evidence ↗</a><p>{lead.research_evidence.software.detail}</p></div>}
                <p><strong>Potential workflow improvement (hypothesis):</strong> {lead.research_evidence.hypothesis}</p>
                <p className="text-xs text-slate-500">Score: hiring +{lead.research_evidence.breakdown.hiring}, workflow +{lead.research_evidence.breakdown.workflow}, verified employee size +{lead.research_evidence.breakdown.size}, direct buyer route +{lead.research_evidence.breakdown.contact}, software +{lead.research_evidence.breakdown.software}. This is a fit score, not a probability of purchase.</p>
            </div>
        </details>}
        {(lead.suggestions.discovery_question || lead.suggestions.objection) && <details className="mt-4 rounded-xl border border-slate-500/40 p-3 text-sm">
            <summary className="cursor-pointer font-semibold">Discovery preparation</summary>
            {lead.suggestions.discovery_question && <p className="mt-2"><strong>Ask:</strong> {lead.suggestions.discovery_question}</p>}
            {lead.suggestions.objection && <p className="mt-2"><strong>Possible objection:</strong> {lead.suggestions.objection}</p>}
            {lead.suggestions.objection_response && <p className="mt-2"><strong>Response:</strong> {lead.suggestions.objection_response}</p>}
        </details>}
        <div className="mt-5 border-t border-slate-500/30 pt-4">
            <h3 className="font-semibold">Next action</h3>
            <p className="mt-1 text-sm">{lead.stage === 'new' ? 'Prepare and approve your first outreach.' :
                next ? `Follow-up ${lead.touches.length} of 4: ${date(next)}${due ? ' · Due' : ''}` :
                lead.stage === 'contacted' ? 'Outreach sequence completed. No automatic follow-ups.' :
                'Cold outreach paused or closed. Update the outcome or notes as appropriate.'}</p>
            {nextStages(lead.stage).length > 0 && <label className="mt-3 block text-sm">
                Record an outcome
                <select className={field} disabled={busy || dirty || notes !== lead.notes} value="" onChange={event => {
                    if (event.target.value) void update({ kind: 'stage', stage: event.target.value as Stage });
                }}>
                    <option value="">Choose an actual outcome…</option>
                    {nextStages(lead.stage).map(stage => <option key={stage} value={stage}>{stage === 'proposal' ? 'Proposal sent manually' : stage === 'won' ? 'Won — agreement signed' : stageLabels[stage]}</option>)}
                </select>
            </label>}
        </div>
        {working && <div className="mt-5 border-t border-slate-500/30 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">{lead.touches.length ? 'Follow-up draft' : 'Outreach draft'}</h3>
                <span className="text-xs font-medium">{dirty ? 'Unsaved changes · approval will reset' : lead.approved_at ? 'Saved version approved' : 'Not approved'}</span>
            </div>
            <p className="mt-2 text-xs text-slate-500">Review evidence and destination. Save before approving. Approval never sends a message.</p>
            {lead.touches.length === 0 && <div className="mt-3 flex flex-wrap gap-2">
                {lead.suggestions.email_body && <button className={outline} type="button" disabled={busy || notes !== lead.notes} onClick={() => setDraft(initialDraft(lead.suggestions, draft.channel === 'email' ? draft.destination : '', 'email'))}>Use prepared email</button>}
                {lead.suggestions.linkedin_body && <button className={outline} type="button" disabled={busy || notes !== lead.notes} onClick={() => setDraft(initialDraft(lead.suggestions, draft.channel === 'linkedin' ? draft.destination : '', 'linkedin'))}>Use prepared LinkedIn message</button>}
            </div>}
            <button className={`mt-3 ${outline}`} type="button" disabled={busy || notes !== lead.notes}
                onClick={() => draftPatch(outreachStarter(lead.touches.length, draft.channel))}>Insert playbook {lead.touches.length ? 'follow-up' : 'starter'}</button>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="text-sm">Channel
                    <select className={field} value={draft.channel} disabled={busy || notes !== lead.notes} onChange={e => draftPatch({ channel: e.target.value as Draft['channel'], destination: '' })}>
                        {channels.map(channel => <option key={channel} value={channel}>{channel}</option>)}
                    </select>
                </label>
                <label className="text-sm">Verified destination<input className={field} maxLength={260} value={draft.destination} disabled={busy || notes !== lead.notes} onChange={e => draftPatch({ destination: e.target.value })} placeholder={draft.channel === 'email' ? 'Business email address' : draft.channel === 'linkedin' ? 'https://www.linkedin.com/in/…' : draft.channel === 'phone' ? 'Business phone number' : 'Professional contact route'} /></label>
            </div>
            {draft.channel === 'email' && <label className="mt-3 block text-sm">Subject<input className={field} maxLength={200} value={draft.subject} disabled={busy || notes !== lead.notes} onChange={e => draftPatch({ subject: e.target.value })} /></label>}
            <label className="mt-3 block text-sm">Message or call notes<textarea className={field} rows={8} maxLength={5000} value={draft.body} disabled={busy || notes !== lead.notes} onChange={e => draftPatch({ body: e.target.value })} /></label>
            <div className="mt-3 flex flex-wrap gap-2">
                <button className={outline} type="button" disabled={busy || !dirty || notes !== lead.notes} onClick={() => void update({ kind: 'save_draft', draft })}>Save draft</button>
                {dirty && <button className={outline} type="button" disabled={busy} onClick={() => setDraft({ ...lead.draft })}>Discard draft edits</button>}
                <button className={primary} type="button" disabled={busy || dirty || notes !== lead.notes || !!lead.approved_at || !canApprove(lead)} onClick={() => void update({ kind: 'approve' })}>Approve saved version</button>
                {lead.draft.channel === 'email' && <button className={outline} type="button" disabled={!canCopy || busy} onClick={() => void copy(lead.draft.subject, 'Subject')}>Copy subject</button>}
                <button className={outline} type="button" disabled={!canCopy || busy} onClick={() => void copy(lead.draft.body, 'Message')}>Copy message</button>
                <button className={outline} type="button" disabled={!canCopy || busy || notes !== lead.notes} onClick={() => void update({ kind: 'record_contact' })}>I contacted them — record now</button>
            </div>
            <p className="mt-2 text-xs text-slate-500">Use copy to contact the prospect yourself; only record a contact if you actually made it. Follow-ups are spaced from recorded contact dates.</p>
        </div>}
        <GmailLead lead={lead} connected={gmailConnected} eligible={canCopy && draft.channel==='email' && notes===lead.notes} busy={busy} send={send} refresh={refresh} />
        <DealWorkspace lead={lead} busy={busy} disabled={dirty || notes !== lead.notes} update={update} announce={announce} />
        <div className="mt-5 border-t border-slate-500/30 pt-4">
            <h3 className="font-semibold">CRM notes</h3>
            <label className="mt-2 block text-sm">Sales conversation notes (no confidential client or case information)
                <textarea className={field} rows={3} maxLength={5000} value={notes} disabled={busy || dirty} onChange={e => setNotes(e.target.value)} />
            </label>
            <div className="mt-2 flex flex-wrap gap-2">
                <button className={outline} type="button" disabled={busy || notes === lead.notes || dirty} onClick={() => void update({ kind: 'notes', notes })}>Save notes</button>
                {notes !== lead.notes && <button className={outline} type="button" disabled={busy} onClick={() => setNotes(lead.notes)}>Discard note edits</button>}
            </div>
            <h3 className="mt-4 font-semibold">Recorded contacts ({lead.touches.length})</h3>
            {!lead.touches.length && <p className="mt-1 text-sm text-slate-500">No outreach recorded.</p>}
            {lead.touches.map((touch, index) => <details key={index} className="mt-2 rounded-lg border border-slate-500/30 p-2 text-sm">
                <summary className="cursor-pointer">{date(touch.at)} · {touch.channel}</summary>
                <p className="mt-2 break-words">{touch.destination}</p>
                <p className="text-xs text-slate-500">Approved: {date(touch.approved_at)}</p>
                {touch.subject && <p><strong>{touch.subject}</strong></p>}
                <p className="mt-2 whitespace-pre-wrap break-words">{touch.body}</p>
            </details>)}
        </div>
    </section>;
}

export default function SalesCommandCenter() {
    const gmail=useGmail();
    const [view, setView] = useState<'pipeline' | 'playbook'>('pipeline');
    const [leads, setLeads] = useState<Prospect[]>([]);
    const [total, setTotal] = useState(0);
    const [page, setPage] = useState(0);
    const [selected, setSelected] = useState('');
    const [filter, setFilter] = useState<Filter>('New');
    const [query, setQuery] = useState('');
    const [input, setInput] = useState('');
    const [busy, setBusy] = useState(false);
    const [loaded, setLoaded] = useState(false);
    const [error, setError] = useState('');
    const [status, setStatus] = useState('');
    const [now, setNow] = useState(() => Date.now());
    const loadPage = useCallback(async (next: number, append: boolean) => {
        setBusy(true); setError('');
        try {
            const result = await request<Page>(`${route}?page=${next}`);
            setLeads(previous => append ? [...new Map([...previous, ...result.leads].map(lead => [lead.id, lead])).values()] : result.leads);
            setTotal(result.total); setPage(next); setLoaded(true);
            if (!append) {
                setSelected('');
                // Load a typical 30-day sales sprint automatically, rather than
                // hiding older due follow-ups behind the first page.
                const last = Math.min(9, Math.ceil(result.total / result.pageSize) - 1);
                for (let first = 1; first <= last; first += 3) {
                    const end = Math.min(first + 2, last);
                    const batch = await Promise.all(Array.from({ length: end - first + 1 }, (_, i) =>
                        request<Page>(`${route}?page=${first + i}`)));
                    setLeads(previous => [...new Map([...previous, ...batch.flatMap(item => item.leads)].map(item => [item.id, item])).values()]);
                    setPage(end);
                }
            }
        } catch (err) { setError(err instanceof Error ? err.message : 'Could not load sales records.'); }
        finally { setBusy(false); }
    }, []);
    useEffect(() => { void loadPage(0, false); }, [loadPage]);
    useEffect(() => {
        const timer = window.setInterval(() => setNow(Date.now()), 60000);
        return () => window.clearInterval(timer);
    }, []);

    useEffect(()=>{const changed=()=>{if(!selected&&!busy)void loadPage(0,false);else setStatus("Chief conversation updated. Save any manual edits, then Refresh to load current records.");};window.addEventListener(CHIEF_CHANGED,changed);return()=>window.removeEventListener(CHIEF_CHANGED,changed);},[selected,busy,loadPage]);
    async function importReport() {
        setBusy(true); setError(''); setStatus('');
        try {
            const payload = JSON.parse(input);
            const result = await request<{ imported: number; duplicates: number }>(route, { method: 'POST',
                headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
            setStatus(`Imported ${result.imported}; skipped ${result.duplicates} duplicate prospect(s). Existing records are unchanged.`);
            setInput(''); setFilter('New'); await loadPage(0, false);
        } catch (err) { setError(err instanceof Error ? err.message : 'Import failed.'); }
        finally { setBusy(false); }
    }

    const lead = leads.find(item => item.id === selected);
    async function update(action: Action) {
        if (!lead || busy) return;
        setBusy(true); setError(''); setStatus('');
        try {
            const result = await request<{ lead: Prospect }>(route, { method: 'PATCH',
                headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: lead.id, version: lead.version, action }) });
            setLeads(previous => previous.map(item => item.id === result.lead.id ? result.lead : item));
            setNow(Date.now());
            setStatus(action.kind === 'approve_deal' ? 'Saved proposal approved. Nothing sent.' : action.kind === 'approve' ? 'Saved version approved. Nothing sent.' : action.kind === 'record_contact' ? 'Manual contact recorded.' : 'Changes saved.');
        } catch (err) { setError(err instanceof Error ? err.message : 'Update failed.'); }
        finally { setBusy(false); }
    }

    async function send(id:string,version:number){
        if(busy)return;setBusy(true);setError('');setStatus('');
        try{const result=await request<{recorded:boolean}>('/api/levelupos/gmail',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'send',id,version,confirm:true})});
            setStatus(result.recorded?'Gmail accepted the email and CRM recorded the contact.':'Gmail accepted the email; CRM review required. Do not resend.');
            await loadPage(0,false);await gmail.refresh();
        }catch(e){setError(e instanceof Error?e.message:'Send not confirmed. Check Gmail before retrying.');await gmail.refresh();}
        finally{setBusy(false);}
    }
    const stats = metrics(leads, now);
    const quoted = leads.filter(p => ['replied','discovery','proposal'].includes(p.stage) && p.deal_plan?.approved_at);
    const signed = leads.filter(p => p.stage === 'won' && p.deal_plan?.approved_at);
    const quotedSetup = quoted.reduce((sum, p) => sum + (p.deal_plan?.setup ?? 0), 0);
    const signedMonthly = signed.reduce((sum, p) => sum + (p.deal_plan?.monthly ?? 0), 0);
    const visible = leads.filter(item => matches(item, filter, now) && `${item.title} ${item.fit}`.toLowerCase().includes(query.toLowerCase()))
        .sort((a, b) => filter === 'Follow-ups due' ? (followUpAt(a) ?? '').localeCompare(followUpAt(b) ?? '') : a.rank - b.rank);
    const progress = (n: number, d: number) => d ? `${(n / d * 100).toFixed(1)}% (${n}/${d})` : '—';
    return <main className="mx-auto max-w-7xl px-4 py-24 sm:px-6">
        <nav className="flex flex-wrap gap-4 text-sm font-medium text-amber-700 dark:text-amber-300" aria-label="Sales navigation">
            <Link href="/levelupos/business">← Business Command Center</Link>
            <Link href="/levelupos/opportunities">Opportunities</Link>
        </nav>
        <header className="mt-5 flex flex-wrap items-end justify-between gap-3">
            <div><h1 className="text-3xl font-bold sm:text-4xl">Sales Command Center</h1><p className="mt-2 text-sm text-slate-500">Level Up Solutions · Review, approve and track qualified prospects.</p></div>
            <div className="flex gap-2"><button className={outline} type="button" onClick={()=>openChief("Update my business")}>Talk to Chief</button><button className={outline} type="button" disabled={busy} onClick={() => void loadPage(0, false)}>Refresh</button></div>
        </header>
        <GmailPanel {...gmail} />
        <div className="mt-5 flex gap-2" aria-label="Sales workspace">
            <button type="button" disabled={busy} aria-pressed={view === 'pipeline'} className={view === 'pipeline' ? primary : outline} onClick={() => setView('pipeline')}>Pipeline</button>
            <button type="button" disabled={busy} aria-pressed={view === 'playbook'} className={view === 'playbook' ? primary : outline} onClick={() => setView('playbook')}>Playbook &amp; packages</button>
        </div>
        {view === 'playbook' && <SalesPlaybookPanel />}
        <div hidden={view !== 'pipeline'}>
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {([['New', stats.new], ['Approved', stats.approved], ['Follow-ups due', stats.due], ['Clients won', stats.won]] as const).map(([label, number]) =>
                <div key={label} className={panel}><p className="text-sm text-slate-500">{label}</p><p className="mt-1 text-3xl font-bold tabular-nums">{loaded ? number : '—'}</p></div>)}
        </div>
        <p className="mt-2 text-xs text-slate-500">{loaded ? `Activity totals for ${leads.length} of ${total} loaded prospects.` : 'Loading activity…'} Counts reflect recorded activity, not forecasts.</p>
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
            <span>Contacted: {stats.contacted}</span><span>Replied: {progress(stats.replied, stats.contacted)}</span>
            <span>Discovery calls: {progress(stats.discovery, stats.contacted)}</span><span>Won: {progress(stats.won, stats.contacted)}</span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3">
            <div className={panel}><p className="text-xs text-slate-500">Approved open setup quotes</p><p className="mt-1 text-xl font-bold">{loaded ? dollars(quotedSetup) : '—'}</p></div>
            <div className={panel}><p className="text-xs text-slate-500">Won monthly care quoted</p><p className="mt-1 text-xl font-bold">{loaded ? dollars(signedMonthly) : '—'}</p></div>
        </div>
        <p className="mt-1 text-xs text-slate-500">Approved deal terms on loaded prospects only, not cash collected or verified recurring revenue.</p>
        <ResearchPanel showToday={() => { setFilter("Today’s AI leads"); setQuery(""); void loadPage(0, false); }} reload={() => loadPage(0, false)} />
        <details className={`my-6 ${panel}`}>
            <summary className="cursor-pointer font-semibold">Manual import (optional fallback)</summary>
            <p className="mt-2 text-sm text-slate-500">Upload or paste the real JSON report from the daily prospecting automation. Existing firm names or stable IDs are skipped, including opted-out firms. Daily AI research adds leads automatically when configured; importing a file is optional.</p>
            <label className="mt-3 block text-sm">JSON file<input type="file" accept=".json,application/json" className="mt-1 block max-w-full text-sm" disabled={busy} onChange={async e => {
                const file = e.target.files?.[0]; e.target.value = '';
                if (!file) return;
                if (file.size > 1000000) { setError('JSON must be smaller than 1 MB.'); return; }
                try { setInput(await file.text()); setError(''); } catch { setError('Could not read file.'); }
            }} /></label>
            <label className="mt-3 block text-sm">Report JSON<textarea rows={4} className={field} value={input} disabled={busy} maxLength={1000000} onChange={e => setInput(e.target.value)} /></label>
            <button className={primary} type="button" disabled={busy || !input.trim()} onClick={() => void importReport()}>Import prospects</button>
        </details>
        {error && <p className="my-3 rounded-xl border border-red-500/50 p-3 text-sm text-red-700 dark:text-red-300" role="alert">{error}</p>}
        <p className="my-2 text-sm" role="status">{busy ? 'Working…' : status}</p>
        <div className="flex flex-wrap gap-2" aria-label="Prospect views">
            {filters.map(item => <button key={item} type="button" aria-pressed={filter === item} onClick={() => setFilter(item)} className={filter === item ? primary : outline}>{item}</button>)}
        </div>
        <div className="mt-4 grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)]">
            <section className={panel} aria-label="Prospects list">
                <label className="block text-sm">Search loaded prospects<input className={field} value={query} onChange={e => setQuery(e.target.value)} placeholder="Firm name or fit" /></label>
                <p className="my-3 text-xs text-slate-500">{visible.length} in this view · Save edits before switching firms or refreshing.</p>
                {!visible.length && <p className="py-6 text-center text-sm text-slate-500">{loaded ? 'No matching prospects. Import a real report or choose another view.' : 'No records loaded.'}</p>}
                <div className="space-y-2 lg:max-h-[720px] lg:overflow-y-auto">
                    {visible.map(item => <button key={item.id} type="button" disabled={busy} aria-pressed={selected === item.id}
                        className={`w-full rounded-xl border p-3 text-left focus-visible:outline-2 focus-visible:outline-amber-500 ${selected === item.id ? 'border-amber-500 bg-amber-500/10' : 'border-slate-500/30 hover:border-amber-500/60'}`}
                        onClick={() => setSelected(item.id)}>
                        <div className="flex items-start justify-between gap-2">
                            <span className="break-words text-sm font-semibold">{item.title}</span>
                            <span className="shrink-0 text-xs text-slate-500">#{item.rank}</span>
                        </div>
                        <p className="mt-1 text-xs">{item.fit} · {stageLabels[item.stage]}{item.approved_at ? ' · Approved' : ''}</p>
                    </button>)}
                </div>
                {leads.length < total && <button className={`mt-4 w-full ${outline}`} type="button" disabled={busy} onClick={() => void loadPage(page + 1, true)}>Load more prospects ({leads.length}/{total})</button>}
            </section>
            {lead ? <LeadReview key={`${lead.id}:${lead.version}`} lead={lead} now={now} busy={busy} update={update} announce={setStatus} gmailConnected={!!gmail.status?.connected} send={send} refresh={async()=>{await loadPage(0,false);await gmail.refresh();}} /> :
                <section className={`${panel} flex min-h-40 items-center justify-center text-sm text-slate-500`}>Select a firm to review its evidence and outreach.</section>}
        </div>
        </div>
    </main>;
}

