'use client';

import { foundingEmail } from '@/lib/levelupos/sales-email';
import EmailPreview from './EmailPreview';
import EmailQueue from './EmailQueue';
import LinkedInQueue from './LinkedInQueue';
import SharedEmailTemplate,{type SharedEmailSource} from './SharedEmailTemplate';
import FirstClientPlan from './FirstClientPlan';
import { GmailPanel, GmailLead, useGmail } from './GmailPanel';
import Link from 'next/link';
import { CHIEF_CHANGED, openChief } from '@/lib/levelupos/chief-client';
import ResearchPanel from './ResearchPanel';
import { SalesPlaybookPanel, DealWorkspace } from './SalesPlaybook';
import { sectorOf, easternClock } from '@/lib/levelupos/sales-research';
import { useCallback, useEffect, useState } from 'react';
import {
  canApprove,
  canWork,
  channels,
  followUpAt,
  initialDraft,
  metrics,
  nextStages,
  stageLabels,
  playbookDraft,
  knownContact,
  validContact,
  type ContactOption,
  dollars,
  type Action,
  type Draft,
  type Prospect,
  type Stage,
} from '@/lib/levelupos/sales';

const route = '/api/levelupos/sales';
const panel = 'rounded-2xl border border-slate-500/30 bg-slate-500/[0.035] p-4 sm:p-5';
const outline =
  'min-h-11 rounded-lg border border-slate-500/60 px-3 py-2 text-sm font-medium hover:border-amber-500 focus-visible:outline-2 focus-visible:outline-amber-500 disabled:cursor-not-allowed disabled:opacity-40';
const primary =
  'min-h-11 rounded-lg bg-amber-400 px-3 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-300 focus-visible:outline-2 focus-visible:outline-amber-500 disabled:cursor-not-allowed disabled:opacity-40';
const field = 'mt-1 w-full rounded-lg border border-slate-500/60 bg-transparent px-3 py-2 text-sm';
const filters = [
  'Today’s AI leads',
  'New',
  'Approval queue',
  'Approved',
  'Follow-ups due',
  'Pipeline',
  'Closed',
  'All',
] as const;
type Filter = (typeof filters)[number];
type Page = { leads: Prospect[]; total: number; pageSize: number };
const date = (value: string) =>
  new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { ...init, cache: 'no-store' });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? 'Request failed.');
  return data as T;
}
function matches(lead: Prospect, filter: Filter, now: number) {
  const follow = followUpAt(lead);
  switch (filter) {
    case 'Today’s AI leads':
      return Boolean(
        lead.research_run_id &&
        lead.research_evidence &&
        Number.isFinite(Date.parse(lead.research_evidence.verified_at)) &&
        easternClock(new Date(lead.research_evidence.verified_at)).date === easternClock(new Date(now)).date,
      );
    case 'New':
      return lead.stage === 'new';
    case 'Approval queue':
      return canWork(lead) && !!lead.draft.body && !lead.approved_at;
    case 'Approved':
      return canWork(lead) && !!lead.approved_at;
    case 'Follow-ups due':
      return !!follow && Date.parse(follow) <= now;
    case 'Pipeline':
      return ['contacted', 'replied', 'discovery', 'proposal'].includes(lead.stage);
    case 'Closed':
      return ['won', 'lost', 'skipped', 'opt_out'].includes(lead.stage);
    case 'All':
      return true;
  }
}

function LeadReview({
  lead,
  now,
  busy,
  update,
  announce,
  connected,
  send,
  refresh,
  onShared,
}: {
  onShared:(source:SharedEmailSource)=>void;
  connected: boolean;
  send: (id: string, version: number) => Promise<void>;
  refresh: () => Promise<void>;
  lead: Prospect;
  now: number;
  busy: boolean;
  update: (action: Action) => Promise<void>;
  announce: (message: string) => void;
}) {
  type Channel = Draft['channel'];
  type Contacts = Partial<Record<Channel, ContactOption[]>>;
  const [channel, setChannel] = useState(lead.draft.channel);
  const [edits, setEdits] = useState<Partial<Record<Channel, Partial<Draft>>>>({});
  const [found, setFound] = useState<Contacts | null>(null);
  const [failed, setFailed] = useState(false);
  const [notes, setNotes] = useState(lead.notes);
  const next = followUpAt(lead);
  const due = lead.stage === 'new' || (next !== null && Date.parse(next) <= now);
  const working = canWork(lead);
  const searchable = channel === 'email' || channel === 'linkedin';
  const known = knownContact(lead, channel);
  const options = found?.[channel] || [];
  const destination = known || (options.length === 1 ? options[0].destination : '');
  const saved = lead.draft.channel === channel;
  const prepared =
    !lead.touches.length &&
    (channel === 'email'
      ? lead.suggestions.email_body
      : channel === 'linkedin' && lead.suggestions.linkedin_body);
  const starter = playbookDraft(lead.touches.length, channel);
  if (channel === 'email') starter.body = foundingEmail(starter.body);
  const template = prepared
    ? initialDraft(lead.suggestions, destination, channel)
    : { channel, destination, ...starter };
  const original = saved ? lead.draft : template;
  const current = { ...original, ...edits[channel] };
  const needsLookup = working && searchable && !known && !!lead.research_domain && !!lead.research_evidence;
  useEffect(() => {
    if (!needsLookup || found) return;
    const controller = new AbortController();
    request<Contacts>(route + '/contacts?id=' + encodeURIComponent(lead.id), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
    })
      .then((data) => {
        if (!controller.signal.aborted) setFound(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setFailed(true);
          setFound({});
        }
      });
    return () => controller.abort();
  }, [lead.id, needsLookup, found]);
  const draft =
    edits[channel]?.destination === undefined && searchable && !validContact(channel, current.destination)
      ? { ...current, destination }
      : current;
  const dirty = (['channel', 'destination', 'subject', 'body'] as const).some(
    (k) => draft[k] !== lead.draft[k],
  );
  const canCopy = working && due && !dirty && !!lead.approved_at && canApprove(lead);
  const draftPatch = (patch: Partial<Draft>) =>
    setEdits((prev) => ({ ...prev, [channel]: { ...prev[channel], ...patch } }));
  const evidence = lead.research_evidence?.contact;
  const alternate = searchable ? lead.research_evidence?.alternatives?.[channel] : undefined;
  const source =
    (alternate?.destination === draft.destination && alternate?.source) ||
    options.find((o) => o.destination === draft.destination)?.source ||
    (evidence?.destination === draft.destination ? evidence?.url : '');
  const pending = needsLookup && !found;
  const hint =
    notes !== lead.notes
      ? 'Save or discard note edits before continuing.'
      : !validContact(channel, draft.destination)
        ? pending
          ? 'Checking the company website…'
          : options.length
            ? 'Choose a published contact below.'
            : failed
              ? 'Lookup failed. Retry or switch channels.'
              : 'No usable contact found. Try another channel or enter a confirmed destination.'
        : !draft.body.trim()
          ? 'Add a message or choose Playbook.'
          : channel === 'email' && !draft.subject.trim()
            ? 'Add an email subject.'
            : !canApprove({ ...lead, draft })
              ? 'Resolve bracketed placeholders and check the subject before approval.'
              : dirty
                ? 'Save this draft to enable approval.'
                : '';
  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      announce(`${label} copied. Nothing has been sent.`);
    } catch {
      announce('Clipboard unavailable. Select and copy the saved text manually.');
    }
  }
  return (
    <section
      id="prospect-review"
      className={panel + ' scroll-mt-24 min-w-0 [overflow-wrap:anywhere]'}
      aria-label="Selected prospect"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-amber-700 dark:text-amber-300">
            Rank {lead.rank} · {lead.fit}
          </p>
          <h2 className="mt-1 break-words text-2xl font-bold">{lead.title}</h2>
          {lead.research_evidence && (
            <p className="mt-1 text-sm opacity-75">
              {lead.research_evidence.job.title} · {lead.research_evidence.location}
            </p>
          )}
        </div>
        <span className="rounded-full border border-amber-500/50 px-3 py-1 text-xs font-semibold">
          {stageLabels[lead.stage]}
        </span>
      </div>
      <details className="my-3">
        <summary className="cursor-pointer py-2 text-sm font-semibold">Fit, contact & source</summary>
        <div className="mt-4 space-y-2 text-sm">
          <p className="whitespace-pre-wrap">
            <strong>Evidence and hypothesis:</strong> {lead.reason}
          </p>
          <p>
            <strong>Verify before outreach:</strong> {lead.blocker}
          </p>
          <p>
            <strong>Reported contact:</strong> {lead.recipient || 'Not supplied'}
            {lead.suggested_channel && ` · ${lead.suggested_channel}`}
          </p>
          <a
            className="font-medium underline decoration-amber-500"
            href={lead.source}
            target="_blank"
            rel="noreferrer"
          >
            Open public source ↗
          </a>
        </div>
      </details>
      {lead.research_evidence && (
        <details className="mt-4 rounded-xl border border-amber-500/40 p-3 text-sm">
          <summary className="cursor-pointer font-semibold">
            AI research evidence · {lead.research_evidence.score}/10
          </summary>
          <p className="mt-2 text-xs text-slate-500">
            Checked {date(lead.research_evidence.verified_at)} · {lead.research_evidence.location} ·{' '}
            {lead.research_evidence.practice}
          </p>
          <div className="mt-3 space-y-3">
            <div>
              <a
                className="font-medium underline decoration-amber-500"
                href={lead.research_evidence.job.url}
                target="_blank"
                rel="noreferrer"
              >
                {lead.research_evidence.opportunity ? 'Primary signal: ' : 'Hiring: '}{lead.research_evidence.job.title} ↗
              </a>
              <p>{lead.research_evidence.job.detail}</p>
              {lead.research_evidence.job.application && <p>{lead.research_evidence.job.application}</p>}
              <p className="text-xs text-slate-500">
                {lead.research_evidence.job.posted_date
                  ? 'Dated ' + lead.research_evidence.job.posted_date
                  : 'Original source date not shown'}
              </p>
            </div>
            {lead.research_evidence.opportunity && (
              <div className="space-y-2">
                <a href={lead.research_evidence.opportunity.discovery.url} target="_blank" rel="noreferrer" className="underline">Discovered via {lead.research_evidence.opportunity.discovery.category.replace(/_/g,' ')} ↗</a>
                {lead.research_evidence.opportunity.signals.map(signal=>(
                  <div key={signal.kind}>
                    <a href={signal.url} target="_blank" rel="noreferrer" className="font-medium underline decoration-amber-500">{signal.kind.replace(/_/g,' ')} ↗</a>
                    <p>{signal.detail}{signal.observed_date ? ' · '+signal.observed_date : ''}</p>
                  </div>
                ))}
                <a href={lead.research_evidence.opportunity.workflow.url} target="_blank" rel="noreferrer" className="underline">Recurring workflow evidence ↗</a>
                <p>{lead.research_evidence.opportunity.workflow.detail}</p>
                <a href={lead.research_evidence.opportunity.impact.url} target="_blank" rel="noreferrer" className="underline">Impact evidence ↗</a>
                <p>{lead.research_evidence.opportunity.impact.detail}</p>
                <p>Potential benefit: {lead.research_evidence.opportunity.impact.mechanism}</p>
                {lead.research_evidence.opportunity.impact.metric && <p>Observed metric: {lead.research_evidence.opportunity.impact.metric}</p>}
              </div>
            )}
            <div>
              <a
                className="font-medium underline decoration-amber-500"
                href={lead.research_evidence.team.url}
                target="_blank"
                rel="noreferrer"
              >
                Firm size: {lead.research_evidence.team.count} {lead.research_evidence.team.count_type} ↗
              </a>
              <p>{lead.research_evidence.team.detail}</p>
            </div>
            <div>
              <a
                className="font-medium underline decoration-amber-500"
                href={lead.research_evidence.contact.url}
                target="_blank"
                rel="noreferrer"
              >
                Public contact: {lead.research_evidence.contact.buyer} ↗
              </a>
              <p>{lead.research_evidence.contact.detail}</p>
            </div>
            {lead.research_evidence.software && (
              <div>
                <a
                  className="font-medium underline decoration-amber-500"
                  href={lead.research_evidence.software.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  Software evidence ↗
                </a>
                <p>{lead.research_evidence.software.detail}</p>
              </div>
            )}
            <p>
              <strong>Potential workflow improvement (hypothesis):</strong>{' '}
              {lead.research_evidence.hypothesis}
            </p>
            <p className="text-xs text-slate-500">
              {lead.research_evidence.opportunity ? <>
                Opportunity score v2: {Object.entries(lead.research_evidence.opportunity.breakdown).map(([key,points])=>key+' +'+points).join(', ')}.
              </> : <>
                Hiring score v1: hiring +{lead.research_evidence.breakdown.hiring}, workflow +{lead.research_evidence.breakdown.workflow},
                size +{lead.research_evidence.breakdown.size}, direct buyer +{lead.research_evidence.breakdown.contact}, software +{lead.research_evidence.breakdown.software}.
              </>} This is a fit score. Purchase intent is unconfirmed.
            </p>
          </div>
        </details>
      )}
      {(lead.suggestions.discovery_question || lead.suggestions.objection) && (
        <details className="mt-4 rounded-xl border border-slate-500/40 p-3 text-sm">
          <summary className="cursor-pointer font-semibold">Discovery preparation</summary>
          {lead.suggestions.discovery_question && (
            <p className="mt-2">
              <strong>Ask:</strong> {lead.suggestions.discovery_question}
            </p>
          )}
          {lead.suggestions.objection && (
            <p className="mt-2">
              <strong>Possible objection:</strong> {lead.suggestions.objection}
            </p>
          )}
          {lead.suggestions.objection_response && (
            <p className="mt-2">
              <strong>Response:</strong> {lead.suggestions.objection_response}
            </p>
          )}
        </details>
      )}
      <div className="mt-5 border-t border-slate-500/30 pt-4">
        <h3 className="font-semibold">
          {!working
            ? '4 · Review outcome'
            : lead.approved_at
              ? '3 · Send approved message'
              : lead.touches.length
                ? '2 · Prepare follow-up'
                : '1 · Verify fit and contact'}
        </h3>
        <p className="mt-1 text-sm">
          {lead.stage === 'new'
            ? lead.approved_at
              ? 'Gmail logs confirmed sends. Record manual outreach after sending.'
              : 'Check the source and recipient, then review the draft.'
            : next
              ? `Follow-up ${lead.touches.length} of 4: ${date(next)}${due ? ' · Due' : ''}`
              : lead.stage === 'contacted'
                ? 'Outreach sequence completed. No automatic follow-ups.'
                : 'Cold outreach paused or closed. Update the outcome or notes as appropriate.'}
        </p>
        {nextStages(lead.stage).length > 0 && (
          <label className="mt-3 block text-sm">
            Record an outcome
            <select
              className={field}
              disabled={busy || dirty || notes !== lead.notes}
              value=""
              onChange={(event) => {
                if (event.target.value) void update({ kind: 'stage', stage: event.target.value as Stage });
              }}
            >
              <option value="">Choose an actual outcome…</option>
              {nextStages(lead.stage).map((stage) => (
                <option key={stage} value={stage}>
                  {stage === 'proposal'
                    ? 'Proposal sent manually'
                    : stage === 'won'
                      ? 'Won — agreement signed'
                      : stageLabels[stage]}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {working && (
        <div className="mt-5 border-t border-slate-500/30 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">{lead.touches.length ? 'Follow-up draft' : '2 · Review draft'}</h3>
            <span className="text-xs font-medium">
              {dirty
                ? 'Unsaved changes · approval will reset'
                : lead.approved_at
                  ? 'Saved version approved'
                  : 'Not approved'}
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-500">Approval does not send outreach.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {(['email', 'linkedin'] as const).map((kind) => (
              <button
                key={kind}
                type="button"
                className={channel === kind ? primary : outline}
                aria-pressed={channel === kind}
                disabled={busy || notes !== lead.notes}
                onClick={() => {
                  setChannel(kind);
                  if (kind === channel)
                    draftPatch({
                      body: template.body,
                      subject: template.subject,
                      destination: draft.destination || destination,
                    });
                }}
              >
                {kind === 'email' ? 'Email' : 'LinkedIn'}
              </button>
            ))}
            <button
              type="button"
              className={outline}
              disabled={busy || notes !== lead.notes}
              onClick={() =>
                draftPatch({
                  ...(!lead.touches.length && (prepared || saved && lead.draft.body.trim())
                    ? { subject: prepared ? template.subject : lead.draft.subject, body: prepared ? template.body : lead.draft.body }
                    : starter),
                  ...(destination && !draft.destination ? { destination } : {}),
                })
              }
            >
              Playbook
            </button>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="text-sm">
              Channel
              <select
                className={field}
                value={draft.channel}
                disabled={busy || notes !== lead.notes}
                onChange={(e) => setChannel(e.target.value as Channel)}
              >
                {channels.map((channel) => (
                  <option key={channel} value={channel}>
                    {channel}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              Verified destination
              <input
                className={field}
                maxLength={260}
                value={draft.destination}
                disabled={busy || notes !== lead.notes}
                onChange={(e) => draftPatch({ destination: e.target.value })}
                placeholder={
                  draft.channel === 'email'
                    ? 'Business email address'
                    : draft.channel === 'linkedin'
                      ? 'https://www.linkedin.com/in/…'
                      : draft.channel === 'phone'
                        ? 'Business phone number'
                        : 'Professional contact route'
                }
              />
            </label>
          </div>
          <div className="mt-2 text-sm" role="status">
            {source && (
              <a className="underline" href={source} target="_blank" rel="noopener noreferrer">
                Review published contact ↗
              </a>
            )}
            {hint && <p>{hint}</p>}
            {options.length > 1 &&
              options.map((o) => (
                <button
                  type="button"
                  className={outline + ' break-all'}
                  key={o.destination}
                  disabled={busy || notes !== lead.notes}
                  onClick={() => draftPatch({ destination: o.destination })}
                >
                  {o.destination}
                </button>
              ))}
            {needsLookup && found && !options.length && !draft.destination && (
              <button
                type="button"
                className={outline}
                onClick={() => {
                  setFound(null);
                  setFailed(false);
                }}
              >
                Retry lookup
              </button>
            )}
          </div>
          {draft.channel === 'email' && (
            <label className="mt-3 block text-sm">
              Subject
              <input
                className={field}
                maxLength={200}
                value={draft.subject}
                disabled={busy || notes !== lead.notes}
                onChange={(e) => draftPatch({ subject: e.target.value })}
              />
            </label>
          )}
          <label className="mt-3 block text-sm">
            Message or call notes
            <textarea
              className={field}
              rows={5}
              maxLength={5000}
              value={draft.body}
              disabled={busy || notes !== lead.notes}
              onChange={(e) => draftPatch({ body: e.target.value })}
            />
          </label>
          {channel === 'email' && <>
            {lead.suggestions.email_template_review_required&&<p className="text-sm text-amber-700 dark:text-amber-300">Shared paragraphs need individual review before approval.</p>}
            <EmailPreview body={draft.body} />
            {!lead.touches.length&&<button className={outline} type="button" disabled={busy} onClick={()=>onShared({title:lead.title,body:draft.body})}>Use shared paragraphs</button>}
          </>}
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              className={outline}
              type="button"
              disabled={busy || !dirty || notes !== lead.notes}
              onClick={() => void update({ kind: 'save_draft', draft })}
            >
              Save draft
            </button>
            {dirty && (
              <button
                className={outline}
                type="button"
                disabled={busy}
                onClick={() => {
                  setChannel(lead.draft.channel);
                  setEdits({ [lead.draft.channel]: lead.draft });
                }}
              >
                Discard draft edits
              </button>
            )}
            <button
              className={primary}
              type="button"
              disabled={busy || dirty || notes !== lead.notes || !!lead.approved_at || !canApprove(lead)}
              onClick={() => void update({ kind: 'approve' })}
            >
              Approve saved version
            </button>
            {canCopy && channel === 'linkedin' && (
              <a className={primary} href={lead.draft.destination} target="_blank" rel="noopener noreferrer">
                Open LinkedIn ↗
              </a>
            )}
            {channel === 'email' && (
              <button
                className={outline}
                type="button"
                disabled={!canCopy || busy}
                onClick={() => void copy(lead.draft.subject, 'Subject')}
              >
                Copy subject
              </button>
            )}
            <button
              className={outline}
              type="button"
              disabled={!canCopy || busy}
              onClick={() => void copy(lead.draft.body, 'Message')}
            >
              Copy message
            </button>
            <button
              className={outline}
              type="button"
              disabled={!canCopy || busy || notes !== lead.notes}
              onClick={() => void update({ kind: 'record_contact' })}
            >
              {channel === 'linkedin' ? 'Mark sent on LinkedIn' : 'Record manual contact'}
            </button>
          </div>
        </div>
      )}
      {((working && channel === 'email') || !working) && (
        <GmailLead
          lead={lead}
          connected={connected}
          eligible={canCopy && channel === 'email' && notes === lead.notes}
          busy={busy}
          send={send}
          refresh={refresh}
        />
      )}
      <DealWorkspace
        lead={lead}
        busy={busy}
        disabled={dirty || notes !== lead.notes}
        update={update}
        announce={announce}
      />
      <details className="my-3">
        <summary className="cursor-pointer py-2 text-sm font-semibold">Notes & history</summary>

        <label className="mt-2 block text-sm">
          Sales conversation notes (no confidential client or case information)
          <textarea
            className={field}
            rows={3}
            maxLength={5000}
            value={notes}
            disabled={busy || dirty}
            onChange={(e) => setNotes(e.target.value)}
          />
        </label>
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            className={outline}
            type="button"
            disabled={busy || notes === lead.notes || dirty}
            onClick={() => void update({ kind: 'notes', notes })}
          >
            Save notes
          </button>
          {notes !== lead.notes && (
            <button className={outline} type="button" disabled={busy} onClick={() => setNotes(lead.notes)}>
              Discard note edits
            </button>
          )}
        </div>
        <h3 className="mt-4 font-semibold">Recorded contacts ({lead.touches.length})</h3>
        {!lead.touches.length && <p className="mt-1 text-sm text-slate-500">No outreach recorded.</p>}
        {lead.touches.map((touch, index) => (
          <details key={index} className="mt-2 rounded-lg border border-slate-500/30 p-2 text-sm">
            <summary className="cursor-pointer">
              {date(touch.at)} · {touch.channel}
            </summary>
            <p className="mt-2 break-words">{touch.destination}</p>
            <p className="text-xs text-slate-500">Approved: {date(touch.approved_at)}</p>
            {touch.subject && (
              <p>
                <strong>{touch.subject}</strong>
              </p>
            )}
            <p className="mt-2 whitespace-pre-wrap break-words">{touch.body}</p>
          </details>
        ))}
      </details>
    </section>
  );
}

export default function SalesCommandCenter({initialView='email'}:{initialView?:'email'|'linkedin'}) {
  const [view, setView] = useState<'email' | 'linkedin' | 'plan' | 'pipeline' | 'playbook' | 'stats' | 'research'>(initialView);
  const [settingsOpen,setSettingsOpen]=useState(false);
  const [sharedSource,setSharedSource]=useState<SharedEmailSource|null>(null);
  const openShared=(source:SharedEmailSource)=>{setView('email');setSettingsOpen(true);setSharedSource(source);requestAnimationFrame(()=>document.getElementById('shared-email-template')?.scrollIntoView({block:'start',behavior:'smooth'}));};
  const [leads, setLeads] = useState<Prospect[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState('');
  const [filter, setFilter] = useState<Filter>('New');
  const [industry, setIndustry] = useState('All industries');
  const [query, setQuery] = useState('');
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const loadPage = useCallback(async (next: number, append: boolean) => {
    setBusy(true);
    setError('');
    try {
      const result = await request<Page>(`${route}?page=${next}`);
      setLeads((previous) =>
        append
          ? [...new Map([...previous, ...result.leads].map((lead) => [lead.id, lead])).values()]
          : result.leads,
      );
      setTotal(result.total);
      setPage(next);
      setLoaded(true);
      if (!append) {
        setSelected('');
        // Load a typical 30-day sales sprint automatically, rather than
        // hiding older due follow-ups behind the first page.
        const last = Math.min(9, Math.ceil(result.total / result.pageSize) - 1);
        for (let first = 1; first <= last; first += 3) {
          const end = Math.min(first + 2, last);
          const batch = await Promise.all(
            Array.from({ length: end - first + 1 }, (_, i) => request<Page>(`${route}?page=${first + i}`)),
          );
          setLeads((previous) => [
            ...new Map(
              [...previous, ...batch.flatMap((item) => item.leads)].map((item) => [item.id, item]),
            ).values(),
          ]);
          setPage(end);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load sales records.');
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    void loadPage(0, false);
  }, [loadPage]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const changed = () => {
      if (!selected && !busy) void loadPage(0, false);
      else
        setStatus('Chief conversation updated. Save any manual edits, then Refresh to load current records.');
    };
    window.addEventListener(CHIEF_CHANGED, changed);
    return () => window.removeEventListener(CHIEF_CHANGED, changed);
  }, [selected, busy, loadPage]);
  async function importReport() {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const payload = JSON.parse(input);
      const result = await request<{ imported: number; duplicates: number }>(route, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      setStatus(
        `Imported ${result.imported}; skipped ${result.duplicates} duplicate prospect(s). Existing records are unchanged.`,
      );
      setInput('');
      setFilter('New');
      await loadPage(0, false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setBusy(false);
    }
  }

  const lead = leads.find((item) => item.id === selected);
  async function update(action: Action) {
    if (!lead || busy) return;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const result = await request<{ lead: Prospect }>(route, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: lead.id, version: lead.version, action }),
      });
      setLeads((previous) => previous.map((item) => (item.id === result.lead.id ? result.lead : item)));
      setNow(Date.now());
      setStatus(
        action.kind === 'approve_deal'
          ? 'Saved proposal approved. Nothing sent.'
          : action.kind === 'approve'
            ? 'Saved version approved. Nothing sent.'
            : action.kind === 'record_contact'
              ? 'Manual contact recorded.'
              : 'Changes saved.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setBusy(false);
    }
  }

  const gmail = useGmail();
  async function refresh() {
    await loadPage(0, false);
    await gmail.refresh();
  }
  async function send(id: string, version: number) {
    if (busy) return;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const result = await request<{ recorded: boolean }>('/api/levelupos/gmail', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'send', id, version, confirm: true }),
      });
      setStatus(
        result.recorded
          ? 'Gmail accepted the email and CRM recorded the contact.'
          : 'Gmail accepted the email. Review the CRM before resending.',
      );
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Send not confirmed. Check Gmail before retrying.');
      await gmail.refresh();
    } finally {
      setBusy(false);
    }
  }
  const stats = metrics(leads, now);
  const quoted = leads.filter(
    (p) => ['replied', 'discovery', 'proposal'].includes(p.stage) && p.deal_plan?.approved_at,
  );
  const signed = leads.filter((p) => p.stage === 'won' && p.deal_plan?.approved_at);
  const quotedSetup = quoted.reduce((sum, p) => sum + (p.deal_plan?.setup ?? 0), 0);
  const signedMonthly = signed.reduce((sum, p) => sum + (p.deal_plan?.monthly ?? 0), 0);
  const visible = leads
    .filter(
      (item) =>
        matches(item, filter, now) &&
        (industry === 'All industries' || sectorOf(item.research_evidence?.practice ?? '') === industry) &&
        `${item.title} ${item.fit}`.toLowerCase().includes(query.toLowerCase()),
    )
    .sort((a, b) =>
      filter === 'Follow-ups due'
        ? (followUpAt(a) ?? '').localeCompare(followUpAt(b) ?? '')
        : (b.research_evidence?.score ?? 0) - (a.research_evidence?.score ?? 0) || a.rank - b.rank,
    );
  const queue = industry === 'All industries' && !query && filter === 'New' ? leads : visible;
  const recommended =
    queue
      .filter((l) => matches(l, 'Follow-ups due', now))
      .sort((a, b) => (followUpAt(a) ?? '').localeCompare(followUpAt(b) ?? ''))[0] ??
    queue.find((l) => l.stage === 'new' && matches(l, 'Approved', now)) ??
    queue
      .filter((l) => l.stage === 'new')
      .sort(
        (a, b) => (b.research_evidence?.score ?? 0) - (a.research_evidence?.score ?? 0) || a.rank - b.rank,
      )[0];
  const progress = (n: number, d: number) => (d ? `${((n / d) * 100).toFixed(1)}% (${n}/${d})` : '—');
  return (
    <main className="mx-auto min-w-0 max-w-7xl px-4 pt-5 pb-24 sm:px-6 sm:pt-8">
      <nav
        className="flex flex-wrap gap-4 text-sm font-medium text-amber-700 dark:text-amber-300"
        aria-label="Sales navigation"
      >
        <Link href="/levelupos/business">← Business</Link>
        <Link href="/levelupos/opportunities">Opportunities</Link>
        <Link href="/levelupos/performance">Agent usage</Link>
      </nav>
      <header className="mt-5 flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-bold sm:text-3xl">Sales Command Center</h1>
        <div className="flex gap-2">
          <button className={outline} type="button" onClick={() => openChief('Update my business')}>
            Talk to Chief
          </button>
          <button className={outline} type="button" disabled={busy} onClick={() => void loadPage(0, false)}>
            Refresh
          </button>
        </div>
      </header>
      <div className="my-4 space-y-2 sm:hidden">
        <div role="group" aria-label="Outreach queues" className="grid grid-cols-2 gap-1 rounded-xl bg-slate-500/10 p-1">
          {(['email','linkedin'] as const).map(t=><button key={t} type="button" disabled={busy} aria-pressed={view===t} className="min-h-11 rounded-lg text-sm font-semibold aria-pressed:bg-amber-400 aria-pressed:text-slate-950" onClick={()=>setView(t)}>{t==='email'?'Email queue':'LinkedIn queue'}</button>)}
        </div>
        <select aria-label="Other sales workspaces" className={field+' min-h-11'} disabled={busy} value={view==='email'||view==='linkedin'?'':view}
          onChange={e=>{const v=e.target.value;if(v==='pipeline'||v==='plan'||v==='stats'||v==='research'||v==='playbook')setView(v);}}>
          <option value="" disabled>More workspaces</option><option value="pipeline">Pipeline</option><option value="plan">Plan</option><option value="stats">Stats</option><option value="research">Research</option><option value="playbook">Playbook</option>
        </select>
      </div>
      <div
        className="my-5 hidden grid-cols-4 gap-1 rounded-xl bg-slate-500/10 p-1 sm:grid lg:grid-cols-7"
        role="group"
        aria-label="Sales workspace"
      >
        {(['email', 'linkedin', 'pipeline', 'plan', 'stats', 'research', 'playbook'] as const).map((t) => (
          <button
            key={t}
            type="button"
            disabled={busy}
            aria-pressed={view === t}
            className="min-h-11 rounded-lg text-xs font-semibold capitalize aria-pressed:bg-amber-400 aria-pressed:text-slate-950 sm:text-sm"
            onClick={() => setView(t)}
          >
            {t==='email'?'Email queue':t==='linkedin'?'LinkedIn queue':t}
          </button>
        ))}
      </div>
      {view === 'plan' && <FirstClientPlan leads={leads} total={total} loaded={loaded} now={now} openPipeline={() => setView('pipeline')} />}
      <div hidden={view !== 'email'} className="min-w-0">
        <details className="my-3 rounded-xl border border-slate-500/30 px-3" open={settingsOpen} onToggle={e=>setSettingsOpen(e.currentTarget.open)}>
          <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold">Email settings &amp; shared template <span className="font-normal opacity-75">· {gmail.status?.connected?'Gmail connected':gmail.error?'Gmail unavailable':'Gmail settings'}</span></summary>
          <GmailPanel {...gmail}/>
          <SharedEmailTemplate source={sharedSource} busy={busy} setBusy={setBusy} refresh={refresh}/>
        </details>
        <EmailQueue leads={leads} total={total} busy={busy} setBusy={setBusy} connected={gmail.error ? undefined : gmail.status?.connected ? gmail.status.email : undefined} replaceLead={item=>setLeads(prev=>prev.map(p=>p.id===item.id?item:p))} refresh={refresh} onShared={openShared}/>
      </div>
      <div hidden={view !== 'linkedin'} className="min-w-0"><LinkedInQueue leads={leads} busy={busy} setBusy={setBusy} replaceLead={item=>setLeads(prev=>prev.map(p=>p.id===item.id?item:p))}/></div>
      {(view==='email'||view==='linkedin')&&leads.length<total&&<button type="button" className={outline+' mt-4 w-full'} disabled={busy} onClick={()=>void loadPage(page+1,true)}>Load more prospects ({leads.length}/{total})</button>}
      {view === 'playbook' && <SalesPlaybookPanel />}
      <div hidden={view !== 'stats'}>
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {(
            [
              ['New', stats.new],
              ['Approved', stats.approved],
              ['Follow-ups due', stats.due],
              ['Clients won', stats.won],
            ] as const
          ).map(([label, number]) => (
            <div key={label} className={panel}>
              <p className="text-sm text-slate-500">{label}</p>
              <p className="mt-1 text-3xl font-bold tabular-nums">{loaded ? number : '—'}</p>
            </div>
          ))}
        </div>
        {loaded && leads.length < total && (
          <p>
            Partial totals · {leads.length}/{total}
          </p>
        )}
        <div className="my-4 grid gap-3 rounded-xl bg-slate-500/5 p-4 text-sm tabular-nums sm:grid-cols-2">
          <span>Contacted: {stats.contacted}</span>
          <span>Replied: {progress(stats.replied, stats.contacted)}</span>
          <span>Discovery calls: {progress(stats.discovery, stats.contacted)}</span>
          <span>Won: {progress(stats.won, stats.contacted)}</span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <div className={panel}>
            <p className="text-xs text-slate-500">Approved open setup quotes</p>
            <p className="mt-1 text-xl font-bold">{loaded ? dollars(quotedSetup) : '—'}</p>
          </div>
          <div className={panel}>
            <p className="text-xs text-slate-500">Won monthly care quoted</p>
            <p className="mt-1 text-xl font-bold">{loaded ? dollars(signedMonthly) : '—'}</p>
          </div>
        </div>
        <h2 className="mt-6 font-semibold">Industry results</h2>
        {(['Law', 'HVAC', 'AEC'] as const).map((name) => {
          const group = leads.filter((l) => sectorOf(l.research_evidence?.practice ?? '') === name);
          const m = metrics(group, now);
          return (
            <div key={name} className="my-4 text-sm">
              <div className="flex flex-wrap justify-between gap-2">
                <strong>
                  {name} · {group.length}
                </strong>
                <span>
                  {m.contacted} contacted · {m.replied} replied · {m.won} won
                </span>
              </div>
              <div className="mt-2 h-1.5 rounded-full bg-slate-500/15">
                <div
                  className="h-full rounded-full bg-amber-400"
                  style={{ width: (100 * group.length) / Math.max(leads.length, 1) + '%' }}
                />
              </div>
            </div>
          );
        })}
      </div>
      <div hidden={view !== 'research'}>
        <ResearchPanel
          showToday={() => {
            setView('pipeline');
            setIndustry('All industries');
            setFilter('Today’s AI leads');
            setQuery('');
            void loadPage(0, false);
          }}
          reload={() => loadPage(0, false)}
        />
        <details className={`my-6 ${panel}`}>
          <summary className="cursor-pointer font-semibold">Manual import (optional fallback)</summary>

          <label className="mt-3 block text-sm">
            JSON file
            <input
              type="file"
              accept=".json,application/json"
              className="mt-1 block max-w-full text-sm"
              disabled={busy}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                if (file.size > 1000000) {
                  setError('JSON must be smaller than 1 MB.');
                  return;
                }
                try {
                  setInput(await file.text());
                  setError('');
                } catch {
                  setError('Could not read file.');
                }
              }}
            />
          </label>
          <label className="mt-3 block text-sm">
            Report JSON
            <textarea
              rows={4}
              className={field}
              value={input}
              disabled={busy}
              maxLength={1000000}
              onChange={(e) => setInput(e.target.value)}
            />
          </label>
          <button
            className={primary}
            type="button"
            disabled={busy || !input.trim()}
            onClick={() => void importReport()}
          >
            Import prospects
          </button>
        </details>
      </div>
      {error && (
        <p
          className="my-3 rounded-xl border border-red-500/50 p-3 text-sm text-red-700 dark:text-red-300"
          role="alert"
        >
          {error}
        </p>
      )}
      <p className="my-2 text-sm" role="status">
        {busy ? 'Working…' : status}
      </p>
      <div hidden={view !== 'pipeline'}>
        {recommended && !selected && (
          <button
            className="mb-4 flex w-full items-center justify-between gap-2 rounded-2xl border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-left"
            disabled={busy}
            onClick={() => {
              setFilter(
                matches(recommended, 'Follow-ups due', now)
                  ? 'Follow-ups due'
                  : recommended.approved_at
                    ? 'Approved'
                    : 'New',
              );
              setSelected(recommended.id);
              if (window.innerWidth < 1024)
                requestAnimationFrame(() =>
                  document.getElementById('prospect-review')?.scrollIntoView({ block: 'start' }),
                );
            }}
          >
            <span className="min-w-0 break-words">
              <span className="block text-xs font-semibold uppercase tracking-wider">
                Up next ·{' '}
                {matches(recommended, 'Follow-ups due', now)
                  ? 'Follow up'
                  : recommended.approved_at
                    ? 'Contact'
                    : 'Review'}
              </span>
              {recommended.title}
            </span>
            <span>Start →</span>
          </button>
        )}
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs font-semibold">
            Queue
            <select
              className={field}
              aria-label="Queue"
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value as Filter);
                setSelected('');
              }}
            >
              {filters.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold">
            Industry
            <select
              className={field}
              aria-label="Industry"
              value={industry}
              onChange={(e) => {
                setIndustry(e.target.value);
                setSelected('');
              }}
            >
              {['All industries', 'Law', 'HVAC', 'AEC'].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="mt-4 grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)]">
          <section className={panel+(lead?' hidden lg:block':'')} aria-label="Prospects list">
            <label className="block text-sm">
              Search
              <input
                className={field}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Firm name or fit"
              />
            </label>
            <p className="my-3 text-xs opacity-75">{visible.length} prospects</p>
            {!visible.length && (
              <p className="py-6 text-center text-sm text-slate-500">
                {loaded
                  ? 'No matching prospects. Import a real report or choose another view.'
                  : 'No records loaded.'}
              </p>
            )}
            <div className="space-y-2">
              {visible.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  disabled={busy}
                  aria-pressed={selected === item.id}
                  className={`w-full rounded-xl border p-3 text-left focus-visible:outline-2 focus-visible:outline-amber-500 ${selected === item.id ? 'border-amber-500 bg-amber-500/10' : 'border-slate-500/30 hover:border-amber-500/60'}`}
                  onClick={() => {
                    setSelected(item.id);
                    if (window.innerWidth < 1024)
                      requestAnimationFrame(() =>
                        document.getElementById('prospect-review')?.scrollIntoView({ block: 'start' }),
                      );
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="break-words text-sm font-semibold">{item.title}</span>
                    {item.research_evidence&&<span className="shrink-0 text-xs text-slate-500">{item.research_evidence.score}/10</span>}
                  </div>
                  <p className="mt-1 text-xs">
                    {sectorOf(item.research_evidence?.practice ?? '') ?? 'Other'} · {item.fit} ·{' '}
                    {stageLabels[item.stage]}
                    {item.approved_at ? ' · Approved' : ''}
                  </p>
                </button>
              ))}
            </div>
            {leads.length < total && (
              <button
                className={`mt-4 w-full ${outline}`}
                type="button"
                disabled={busy}
                onClick={() => void loadPage(page + 1, true)}
              >
                Load more prospects ({leads.length}/{total})
              </button>
            )}
          </section>
          {lead ? (
            <div className="min-w-0">
              <button type="button" className={outline+' mb-3 lg:hidden'} onClick={()=>setSelected('')}>← Back to prospects</button>
            <LeadReview
              key={`${lead.id}:${lead.version}`}
              lead={lead}
              now={now}
              busy={busy}
              update={update}
              announce={setStatus}
              connected={!!gmail.status?.connected}
              send={send}
              refresh={refresh}
              onShared={openShared}
            />
            </div>
          ) : (
            <section className={`${panel} flex min-h-40 items-center justify-center text-sm text-slate-500`}>
              Select a prospect to verify fit and prepare outreach.
            </section>
          )}
        </div>
      </div>
    </main>
  );
}

