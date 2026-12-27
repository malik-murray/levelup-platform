// Pure validation and sales workflow rules. No network, account access or sending.
import type { ResearchEvidence } from "./sales-research";
export const stages = ['new', 'contacted', 'replied', 'discovery', 'proposal', 'won', 'lost', 'skipped', 'opt_out'] as const;
export type Stage = typeof stages[number];
export const channels = ['email', 'linkedin', 'phone', 'other'] as const;
export type Channel = typeof channels[number];
export type Draft = { channel: Channel; destination: string; subject: string; body: string };
export type Suggestions = { email_subject: string; email_body: string; linkedin_body: string; discovery_question: string; objection: string; objection_response: string };
export type Touch = Draft & { at: string; approved_at: string };
export type Prospect = {
    id: string; firm_key: string; source_id: string; title: string; rank: number;
    fit: string; outlook: string; reason: string; blocker: string; source: string;
    recipient: string; suggested_channel: string; suggestions: Suggestions;
    stage: Stage; draft: Draft; approved_at: string | null; touches: Touch[];
    replied_at: string | null; discovery_at: string | null; won_at: string | null;
    notes: string; version: number; created_at: string; updated_at: string;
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
    if (draft.channel === 'email') return !!draft.subject.trim() && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.destination);
    if (draft.channel === 'linkedin') {
        try {
            const destination = new URL(draft.destination);
            return destination.protocol === 'https:' && !destination.username && !destination.password &&
                (destination.hostname === 'linkedin.com' || destination.hostname.endsWith('.linkedin.com'));
        } catch { return false; }
    }
    if (draft.channel === 'phone') return draft.destination.replace(/[^0-9]/g, '').length >= 7;
    return true;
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
export type Action = { kind: 'save_draft'; draft: Draft } | { kind: 'approve' } |
    { kind: 'record_contact' } | { kind: 'stage'; stage: Stage } | { kind: 'notes'; notes: string };
export function parseAction(value: unknown): { id: string; version: number; action: Action } {
    const raw = object(value);
    const id = str(raw.id, 'prospect ID', 36, true);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new SalesInputError('Invalid prospect ID.');
    const version = raw.version;
    if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 0 || version >= 2147483647) throw new SalesInputError('Invalid version.');
    const action = object(raw.action);
    switch (action.kind) {
        case 'save_draft': return { id, version, action: { kind: 'save_draft', draft: parseDraft(action.draft) } };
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
        case 'save_draft':
            if (!canWork(lead)) throw new SalesInputError('Outreach is closed for this prospect.');
            return { ...update, draft: action.draft, approved_at: null };
        case 'approve':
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
