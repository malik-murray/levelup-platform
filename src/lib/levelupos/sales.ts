// Pure validation and sales workflow rules. No network, account access or sending.
import type { ResearchEvidence } from "./sales-research";
import {requestEmailReview, reviewerPassed, verifiedEmailDestination, type EmailReview} from "./sales-email-review";
export const stages = ['new', 'contacted', 'replied', 'discovery', 'proposal', 'won', 'lost', 'skipped', 'opt_out'] as const;
export type Stage = typeof stages[number];
export const channels = ['email', 'linkedin', 'phone', 'other'] as const;
export type Channel = typeof channels[number];
export type Draft = { channel: Channel; destination: string; subject: string; body: string };
export type Suggestions = { email_review?: EmailReview; email_template_revision?: number; email_template_review_required?: boolean; email_subject: string; email_body: string; linkedin_body: string; discovery_question: string; objection: string; objection_response: string };
export type Touch = Draft & { at: string; approved_at: string };
export type Prospect = {
    id: string; firm_key: string; source_id: string; title: string; rank: number;
    fit: string; outlook: string; reason: string; blocker: string; source: string;
    recipient: string; suggested_channel: string; suggestions: Suggestions;
    stage: Stage; draft: Draft; approved_at: string | null; touches: Touch[];
    replied_at: string | null; discovery_at: string | null; won_at: string | null;
    notes: string; version: number; created_at: string; updated_at: string;
    deal_plan?: DealPlan | null;
    research_domain?: string | null; research_run_id?: string | null; research_evidence?: ResearchEvidence | null;
};
export type ImportRow = Pick<Prospect, 'firm_key' | 'source_id' | 'title' | 'rank' | 'fit' | 'outlook' | 'reason' | 'blocker' | 'source' | 'recipient' | 'suggested_channel' | 'suggestions' | 'draft'>;
export class SalesInputError extends Error {}

function object(value: unknown): Record<string, unknown> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new SalesInputError('Expected an object.');
    return value as Record<string, unknown>;
}
function str(value: unknown, label: string, max: number, required = false): string {
    if (value === undefined && !required) return '';
    if (typeof value !== 'string' || value.length > max || (required && !value.trim()))
        throw new SalesInputError(`Invalid ${label} (maximum ${max} characters).`);
    return value.trim();
}
function oneOf<T extends string>(value: unknown, list: readonly T[], label: string): T {
    if (typeof value !== 'string' || !list.includes(value as T)) throw new SalesInputError(`Invalid ${label}.`);
    return value as T;
}
function url(value: unknown): string {
    const source = str(value, 'source link', 1500, true);
    try {
        const parsed = new URL(source);
        if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) return source;
    } catch { /* invalid URL */ }
    throw new SalesInputError('Use a valid HTTPS source link without credentials.');
}
export function firmKey(title: string): string {
    const key = title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (!key || key.length > 160) throw new SalesInputError('Firm name needs 1–160 normalized letters or numbers.');
    return key;
}
export function parseDraft(value: unknown): Draft {
    const raw = object(value);
    return { channel: oneOf(raw.channel, channels, 'channel'), destination: str(raw.destination, 'destination', 260),
        subject: str(raw.subject, 'subject', 200), body: str(raw.body, 'draft', 5000) };
}
function parseSuggestions(value: unknown): Suggestions {
    const raw = value === undefined ? {} : object(value);
    return {
        email_subject: str(raw.email_subject, 'suggested subject', 200),
        email_body: str(raw.email_body, 'suggested email', 5000),
        linkedin_body: str(raw.linkedin_body, 'suggested LinkedIn message', 2000),
        discovery_question: str(raw.discovery_question, 'discovery question', 1000),
        objection: str(raw.objection, 'objection', 1000),
        objection_response: str(raw.objection_response, 'objection response', 2000),
    };
}
function channelFor(hint: string): Channel {
    const lower = hint.toLowerCase();
    if (lower.includes('linkedin')) return 'linkedin';
    if (lower.includes('email')) return 'email';
    if (lower.includes('phone') || lower.includes('call')) return 'phone';
    return 'other';
}
export function initialDraft(suggestions: Suggestions, recipient: string, channel: Channel): Draft {
    return { channel, destination: recipient, subject: channel === 'email' ? suggestions.email_subject : '',
        body: channel === 'email' && suggestions.email_body ? suggestions.email_body :
            channel === 'linkedin' && suggestions.linkedin_body ? suggestions.linkedin_body :
            'Hi [name],\n\n[Reference the verified hiring or workflow signal and ask about one intake bottleneck.]\n\nWould a short workflow assessment be useful?\n\n[Signature]' };
}

// Supports the existing Opportunities JSON report and optional sales suggestions.
// Only explicit non-demo reports are persisted. Evidence is supplied by the report,
// not independently verified by this parser.
export function parseSalesImport(value: unknown): ImportRow[] {
    const report = object(value);
    if (report.demo !== false) throw new SalesInputError('Import a real report with demo set to false.');
    if (!Array.isArray(report.items) || report.items.length > 50) throw new SalesInputError('A report must contain up to 50 items.');
    const ids = new Set<string>();
    const rows: ImportRow[] = [];
    for (const entry of report.items) {
        const item = object(entry);
        if (item.category !== 'prospects') continue;
        const id = str(item.id, 'item ID', 64, true);
        if (!/^[a-zA-Z0-9_-]+$/.test(id) || ids.has(id)) throw new SalesInputError('Prospect IDs must be valid and unique within the report.');
        ids.add(id);
        const title = str(item.title, 'firm name', 160, true);
        const rank = item.rank;
        if (typeof rank !== 'number' || !Number.isSafeInteger(rank) || rank < 1 || rank > 100000) throw new SalesInputError('Invalid prospect rank.');
        const recipient = str(item.recipient, 'recipient', 260);
        const suggested_channel = str(item.channel, 'suggested channel', 80);
        const suggestions = parseSuggestions(item.sales);
        const channel = channelFor(suggested_channel || (suggestions.email_body ? 'email' : suggestions.linkedin_body ? 'linkedin' : 'other'));
        rows.push({ firm_key: firmKey(title), source_id: id, title, rank,
            fit: str(item.fit, 'fit', 120, true), outlook: str(item.outlook, 'outlook', 200, true),
            reason: str(item.reason, 'evidence', 1200, true), blocker: str(item.blocker, 'blocker', 450, true),
            source: url(item.source), recipient, suggested_channel, suggestions,
            draft: initialDraft(suggestions, recipient, channel) });
    }
    if (!rows.length) throw new SalesInputError('No prospect items found in this report.');
    return rows.sort((a, b) => a.rank - b.rank);
}

// Calendar policy: 4, 8, 12, 18 days after first contact; never queue another
// touch sooner than 3 elapsed days after the most recent one.
const DAY = 86400000;
const intervals = [4, 8, 12, 18];
export function followUpAt(lead: Pick<Prospect, 'stage' | 'touches'>): string | null {
    if (lead.stage !== 'contacted' || lead.touches.length < 1 || lead.touches.length > intervals.length) return null;
    const first = Date.parse(lead.touches[0].at);
    const last = Date.parse(lead.touches[lead.touches.length - 1].at);
    if (!Number.isFinite(first) || !Number.isFinite(last)) return null;
    return new Date(Math.max(first + intervals[lead.touches.length - 1] * DAY, last + 3 * DAY)).toISOString();
}
export function canWork(lead: Pick<Prospect, 'stage' | 'touches'>): boolean {
    return (lead.stage === 'new' || lead.stage === 'contacted') && lead.touches.length < 5;
}
export function canApprove(lead: Pick<Prospect, 'stage' | 'touches' | 'draft'>): boolean {
    const { draft } = lead;
    if (!canWork(lead) || !draft.destination.trim() || !draft.body.trim() ||
        /\[[^\]\n]+\]/.test([draft.subject, draft.body, draft.destination].join('\n'))) return false;
    return validContact(draft.channel, draft.destination) &&
        (draft.channel !== 'email' || (!!draft.subject.trim() && !/[\r\n]/.test(draft.subject)));
}
export const stageLabels: Record<Stage, string> = {
    new: 'New', contacted: 'Contacted', replied: 'Replied', discovery: 'Discovery call', proposal: 'Proposal',
    won: 'Won', lost: 'Lost', skipped: 'Skipped', opt_out: 'Opted out',
};
export function nextStages(stage: Stage): Stage[] {
    switch (stage) {
        case 'new': return ['skipped', 'opt_out'];
        case 'contacted': return ['replied', 'discovery', 'proposal', 'won', 'lost', 'opt_out'];
        case 'replied': return ['discovery', 'proposal', 'won', 'lost', 'opt_out'];
        case 'discovery': return ['proposal', 'won', 'lost', 'opt_out'];
        case 'proposal': return ['won', 'lost', 'opt_out'];
        case 'won': case 'lost': case 'skipped': return ['opt_out'];
        default: return [];
    }
}
export type Action = { kind: 'queue_email_review'; draft: Draft } | { kind: 'save_draft'; draft: Draft } | { kind: 'approve' } |
    { kind: 'record_contact' } | { kind: 'stage'; stage: Stage } | { kind: 'notes'; notes: string } |
    { kind: 'save_deal'; plan: DealPlan } | { kind: 'approve_deal' };
export function parseAction(value: unknown): { id: string; version: number; action: Action } {
    const raw = object(value);
    const id = str(raw.id, 'prospect ID', 36, true);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new SalesInputError('Invalid prospect ID.');
    const version = raw.version;
    if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 0 || version >= 2147483647) throw new SalesInputError('Invalid version.');
    const action = object(raw.action);
    switch (action.kind) {
        case 'queue_email_review': return { id, version, action: { kind: 'queue_email_review', draft: parseDraft(action.draft) } };
        case 'save_draft': return { id, version, action: { kind: 'save_draft', draft: parseDraft(action.draft) } };
        case 'save_deal': {
            try { return { id, version, action: { kind: 'save_deal', plan: parseDealPlan(action.plan) } }; }
            catch (error) { if (error instanceof DealInputError) throw new SalesInputError(error.message); throw error; }
        }
        case 'approve_deal':
        case 'approve': case 'record_contact': return { id, version, action: { kind: action.kind } };
        case 'stage': return { id, version, action: { kind: 'stage', stage: oneOf(action.stage, stages, 'stage') } };
        case 'notes': return { id, version, action: { kind: 'notes', notes: str(action.notes, 'notes', 5000) } };
        default: throw new SalesInputError('Unknown action.');
    }
}
export function changesFor(lead: Prospect, action: Action, now: string): Partial<Prospect> {
    const update = { version: lead.version + 1, updated_at: now };
    switch (action.kind) {
        case 'notes': return { ...update, notes: action.notes };
        case 'save_deal': {
            if (!dealStage(lead.stage)) throw new SalesInputError('Plan a deal only after a reply, during discovery or proposal.');
            return { ...update, deal_plan: { ...action.plan, approved_at: null, approved_text: null } };
        }
        case 'approve_deal': {
            if (!dealStage(lead.stage) || !lead.deal_plan || !proposalReady(lead.deal_plan))
                throw new SalesInputError('Save a complete deal plan with no placeholders before approval.');
            // Snapshot the exact text approved, so later catalog edits cannot change it.
            const plan = parseDealPlan(lead.deal_plan);
            return { ...update, deal_plan: { ...plan, approved_at: now, approved_text: proposalText(lead.title, plan) } };
        }
        case 'queue_email_review': {
            try {
                const review = requestEmailReview(lead, action.draft, verifiedEmailDestination(lead), !!lead.research_evidence, now);
                return { ...update, suggestions: { ...lead.suggestions, email_review: review } };
            } catch (error) { throw new SalesInputError(error instanceof Error ? error.message : 'Unable to request email review.'); }
        }
        case 'save_draft':
            if (!canWork(lead)) throw new SalesInputError('Outreach is closed for this prospect.');
            return { ...update, draft: action.draft, approved_at: null };
        case 'approve':
            if (lead.stage === 'new' && !lead.touches.length && !lead.approved_at && lead.draft.channel === 'email' && !reviewerPassed(lead.suggestions?.email_review, lead.draft))
                throw new SalesInputError('The Email Review Agent must pass this exact draft before human approval.');
            if (!canApprove(lead)) throw new SalesInputError('Complete the destination, channel, subject (email) and draft; resolve placeholders before approval.');
            return { ...update, approved_at: now };
        case 'record_contact': {
            if (!lead.approved_at || !canApprove(lead)) throw new SalesInputError('Approve the saved draft before recording a contact.');
            if (lead.stage === 'contacted') {
                const due = followUpAt(lead);
                if (!due || Date.parse(now) < Date.parse(due)) throw new SalesInputError('The next follow-up is not due yet.');
            }
            return { ...update, stage: 'contacted', touches: [...lead.touches, { ...lead.draft, at: now, approved_at: lead.approved_at }], approved_at: null,
                draft: { ...lead.draft, subject: '', body: '' } };
        }
        case 'stage': {
            if (!nextStages(lead.stage).includes(action.stage)) throw new SalesInputError('That stage transition is not available.');
            if (['proposal', 'won'].includes(action.stage) && lead.deal_plan && (!lead.deal_plan.approved_at || !lead.deal_plan.approved_text || !proposalReady(lead.deal_plan)))
                throw new SalesInputError('Approve the saved deal plan before recording a proposal or win.');
            return { ...update, stage: action.stage, approved_at: null,
                ...(action.stage === 'replied' && !lead.replied_at ? { replied_at: now } : {}),
                ...(action.stage === 'discovery' && !lead.discovery_at ? { discovery_at: now } : {}),
                ...(action.stage === 'won' && !lead.won_at ? { won_at: now } : {}) };
        }
    }
}
export function metrics(leads: Prospect[], now: number) {
    return {
        new: leads.filter(p => p.stage === 'new').length,
        approved: leads.filter(p => p.approved_at && canApprove(p)).length,
        due: leads.filter(p => { const date = followUpAt(p); return date && Date.parse(date) <= now; }).length,
        contacted: leads.filter(p => p.touches.length > 0).length,
        replied: leads.filter(p => p.replied_at).length,
        discovery: leads.filter(p => p.discovery_at).length,
        won: leads.filter(p => p.won_at).length,
    };
}


// Deterministic catalog and proposal rules. No model, network or sending.
export const servicePackages = [
    { id: 'launch', name: 'Intake Launch', setup: 2500, monthly: 250, timeline: '1–2 weeks', scope: 'One intake form and route, acknowledgment, task notification, handoff guide, testing and one training session.', support: 'Monitoring and up to 1 hour/month of minor changes.' },
    { id: 'growth', name: 'Intake & Follow-up', setup: 5000, monthly: 500, timeline: '2–4 weeks', scope: 'Up to 3 workflows: intake/routing, scheduling/reminders, follow-up/dashboard; up to 2 supported integrations.', support: 'Monitoring and up to 2 hours/month of minor changes.' },
    { id: 'ops', name: 'Practice Ops', setup: 10000, monthly: 900, timeline: '4–6 weeks', scope: 'Up to 5 workflows and 3 supported integrations, reporting, permissions review, training and monitoring.', support: 'Monitoring and up to 4 hours/month of minor changes.' },
] as const;
export type PackageId = typeof servicePackages[number]['id'];
export type DealPlan = {
    package_id: PackageId; setup: number; monthly: number; other_annual_cost: number;
    weekly_hours: number; hourly_cost: number; weeks: number; realization: number;
    problem: string; buyer: string; success: string; scope: string; next_action: string; timeline: string;
    approved_at: string | null; approved_text: string | null;
};
export const discoveryQuestions = [
    'Which repetitive task is slowing down intake or staff? How is it handled today?',
    'What is the weekly volume, time per item, and rework?',
    'What systems are used, and what access and data handling would be authorized?',
    'What measurable result would make a pilot worthwhile?',
    'Who approves the pilot, what is the budget and when is the decision?',
];
export const objectionResponses = [
    ['We already have software', 'Keep it. Identify one handoff or supported integration that still requires manual effort.'],
    ['We are hiring', 'Automation can complement staffing and recover capacity; do not promise headcount reductions.'],
    ['Too expensive', 'Scope down to one bottleneck and compare a conservative value scenario with total cost.'],
    ['Data security', 'Use firm-approved access, synthetic test data and a permissions review. Never guarantee compliance.'],
    ['Not now', 'Ask if a future check-in is welcome and honor opt-outs.'],
] as const;
export const packageFor = (id: PackageId) => servicePackages.find(p => p.id === id)!;
export function newDealPlan(id: PackageId = 'growth'): DealPlan {
    const p = packageFor(id);
    return { package_id: id, setup: p.setup, monthly: p.monthly, other_annual_cost: 0, weekly_hours: 0, hourly_cost: 0,
        weeks: 48, realization: 60, problem: '', buyer: '', success: '', scope: p.scope, next_action: '', timeline: p.timeline, approved_at: null, approved_text: null };
}
export class DealInputError extends Error {}
export function parseDealPlan(value: unknown): DealPlan {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new DealInputError('Invalid deal plan.');
    const raw = value as Record<string, unknown>;
    const id = raw.package_id;
    if (!servicePackages.some(p => p.id === id)) throw new DealInputError('Choose a service package.');
    const num = (key: string, max: number, min = 0) => {
        const v = raw[key];
        if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) throw new DealInputError('Invalid ' + key.replaceAll('_', ' ') + '.');
        return v;
    };
    const str = (key: string, max: number) => {
        const v = raw[key];
        if (typeof v !== 'string' || v.length > max) throw new DealInputError('Invalid ' + key.replaceAll('_', ' ') + '.');
        return v.trim();
    };
    const wholeDollars = (key: string, max: number) => {
        const v = num(key, max);
        if (!Number.isInteger(v)) throw new DealInputError('Quote fees in whole US dollars.');
        return v;
    };
    return { package_id: id as PackageId, setup: wholeDollars('setup', 1000000), monthly: wholeDollars('monthly', 100000),
        other_annual_cost: wholeDollars('other_annual_cost', 1000000), weekly_hours: num('weekly_hours', 500),
        hourly_cost: num('hourly_cost', 1000), weeks: num('weeks', 52, 1), realization: num('realization', 100),
        problem: str('problem', 1000), buyer: str('buyer', 180), success: str('success', 700),
        scope: str('scope', 2000), next_action: str('next_action', 500), timeline: str('timeline', 160), approved_at: null, approved_text: null };
}
export function proposalReady(plan: DealPlan): boolean {
    return plan.setup > 0 && plan.monthly >= 0 && [plan.problem, plan.buyer, plan.success, plan.scope, plan.next_action, plan.timeline]
        .every(v => typeof v === 'string' && v.trim() && !/\[[^\]\n]+\]/.test(v));
}
export function dealStage(stage: string) { return ['replied', 'discovery', 'proposal'].includes(stage); }
export function roi(plan: DealPlan) {
    const annual = plan.weekly_hours * plan.hourly_cost * plan.weeks * plan.realization / 100;
    const firstYear = plan.setup + plan.monthly * 12 + plan.other_annual_cost;
    const monthlyNet = (annual - plan.other_annual_cost) / 12 - plan.monthly;
    return { annual, firstYear, net: annual - firstYear,
        returnPct: firstYear > 0 ? (annual - firstYear) / firstYear * 100 : null,
        payback: monthlyNet > 0 ? plan.setup / monthlyNet : null };
}
export const dollars = (amount: number) => amount.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
export function proposalText(firm: string, plan: DealPlan) {
    const p = packageFor(plan.package_id), r = roi(plan);
    return [
        'Level Up Solutions | Proposed automation pilot for ' + firm,
        'Current process: ' + plan.problem,
        'Proposed package: ' + p.name,
        'Agreed scope: ' + plan.scope,
        'Success criterion: ' + plan.success,
        'Estimated delivery: ' + plan.timeline + ' after agreed scope, deposit, approved access and test data.',
        'Implementation: ' + dollars(plan.setup) + ' (suggested 50% kickoff / 50% acceptance).',
        'Monthly care: ' + dollars(plan.monthly) + '. ' + (plan.monthly > 0 ? p.support : 'No ongoing support included.'),
        'Other annual cost estimate: ' + dollars(plan.other_annual_cost) + '. Confirm client-owned subscriptions, taxes and usage fees before signing.',
        'First-year estimated cost: ' + dollars(r.firstYear) + '.',
        ...(plan.weekly_hours > 0 && plan.hourly_cost > 0 ? [
            'Illustrative annual recovered labor value: ' + dollars(r.annual) + ' (' + plan.weekly_hours + ' hrs/week × ' + plan.hourly_cost.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }) + '/hr × ' + plan.weeks + ' weeks × ' + plan.realization + '% realization).',
            'Illustrative first-year net value: ' + dollars(r.net) + '. Recovered capacity is not guaranteed cash savings.',
        ] : ['No ROI estimate supplied; establish a baseline before claiming savings.']),
        'Exclusions: client licenses and usage costs unless included in writing, complex migrations, custom APIs, legal advice or judgments, and out-of-scope work. Use approved access and synthetic/redacted test data; confidentiality and actual security requirements must be agreed separately.',
        'Next step: ' + plan.next_action,
        'For discussion; subject to final written agreement.',
    ].join('\n\n');
}
export function outreachStarter(touchCount: number, channel: string) {
    const asks = [
        'I noticed [verified public hiring or workflow signal]. I help small firms streamline intake and administrative handoffs. Would a 20-minute workflow assessment be useful?',
        'Is [specific workflow] something your team is looking to improve? I would be happy to map the process with you.',
        'A focused pilot could address [verified bottleneck]. Would it help to discuss how to measure time saved?',
        'Who handles [specific workflow] at your firm? I would appreciate a brief conversation if relevant.',
        'I will close the loop here. If [specific workflow] becomes a priority, feel free to reach out. I will not follow up again.',
    ];
    const body = (channel === 'phone' ? 'Hi [name], this is [your name] with Level Up Solutions. ' : 'Hi [name],\n\n') +
        asks[Math.max(0, Math.min(4, touchCount))] + (channel === 'phone' ? '' : '\n\n[Signature]');
    return { subject: channel === 'email' ? touchCount === 0 ? 'A question about your intake workflow' : 'Following up on intake workflow' : '', body };
}


export type ContactOption = { destination: string; source: string };
export function validContact(channel: Channel, value: string) {
    if (!value || value.length > 260) return false;
    if (channel === 'email') return /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,63}$/i.test(value)
        && !value.includes('..') && value.length <= 254;
    if (channel === 'phone') return /^\+?[\d ().-]+$/.test(value) && value.replace(/\D/g, '').length >= 7;
    if (channel === 'other') return !!value.trim();
    try {
        const u = new URL(value);
        return u.protocol === 'https:' && !u.username && !u.password && !u.port &&
            /(^|\.)linkedin\.com$/.test(u.hostname) && /^\/(in|company)\/[\w%-][\w.%-]*\/?$/i.test(u.pathname);
    } catch { return false; }
}

export function knownContact(lead: Prospect, channel: Channel) {
    const contact = lead.research_evidence?.contact;
    for (const item of [lead.draft, ...lead.touches.slice().reverse(), contact]) {
        if (item?.channel === channel && validContact(channel, item.destination)) return item.destination;
    }
    if (channel === 'email' || channel === 'linkedin') {
        const alternate = lead.research_evidence?.alternatives?.[channel];
        if (alternate && validContact(channel, alternate.destination)) return alternate.destination;
    }
    if (channel === 'other' && channelFor(lead.suggested_channel || '') !== channel) return '';
    const recipient = lead.recipient?.trim() || '';
    if (validContact(channel, recipient)) return recipient;
    if (channel === 'linkedin' && validContact(channel, contact?.url || '')) return contact!.url;
    return '';
}

export function playbookDraft(count: number, channel: Channel) {
    const starter = outreachStarter(count, channel);
    const body = starter.body.replace('Hi [name]', 'Hello').replace('[your name]', 'Malik')
        .replace('I noticed [verified public hiring or workflow signal]. ', '')
        .replace('[specific workflow]', 'intake and follow-up')
        .replace('[verified bottleneck]', 'delays in following up on new inquiries')
        .replace('[Signature]', 'Malik\nLevel Up Solutions');
    return { ...starter, body };
}
