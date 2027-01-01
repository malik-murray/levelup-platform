// Unused draft inventory for the sales queues. Counts sourced, unused first-touch
// drafts only. Does not approve, send, or invent contact destinations.
import type { Prospect } from './sales';

// Keep these ASCII destination patterns in lockstep with the SQL reserve helpers.
const readyEmail = (value: string) => !!value && value.length <= 254 && !/\s/.test(value) && !value.includes('..') && /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,63}$/i.test(value);
const readyLinkedIn = (value: string) => !!value && value.length <= 260 && !/\s/.test(value) && /^https:\/\/([a-z0-9-]+\.)*linkedin\.com\/(in|company)\/[a-z0-9_%-][a-z0-9_.%-]*\/?([?#][!-~]*)?$/i.test(value);


export const EMAIL_RESERVE_TARGET = 100;
export const LINKEDIN_RESERVE_TARGET = 100;
export const REFILL_DAILY_CAP = 3;

function unusedNew(lead: Pick<Prospect, 'stage' | 'replied_at' | 'touches'>) {
    return lead.stage === 'new' && !lead.replied_at && lead.touches.length === 0;
}

export function emailReadyDestination(lead: Prospect): string {
    if (!unusedNew(lead)) return '';
    if (lead.draft.channel === 'email' && readyEmail(lead.draft.destination) && lead.draft.body.trim())
        return lead.draft.destination.trim().toLowerCase();
    const alternate = lead.research_evidence?.alternatives?.email;
    if (alternate && readyEmail(alternate.destination) && (lead.suggestions?.email_body ?? '').trim())
        return alternate.destination.trim().toLowerCase();
    return '';
}

export function sourcedLinkedInDestination(lead: Prospect): string {
    const evidence = lead.research_evidence;
    const candidates: { destination: string; source: string }[] = [];
    if (lead.draft.channel === 'linkedin')
        candidates.push({ destination: lead.draft.destination, source: evidence?.contact?.url ?? '' });
    if (evidence?.contact?.channel === 'linkedin')
        candidates.push({ destination: evidence.contact.destination, source: evidence.contact.url });
    const alternate = evidence?.alternatives?.linkedin;
    if (alternate) candidates.push({ destination: alternate.destination, source: alternate.source });
    for (const candidate of candidates) {
        if (readyLinkedIn(candidate.destination) && candidate.source.startsWith('https://'))
            return candidate.destination;
    }
    return '';
}

export function linkedinReadyDestination(lead: Prospect): string {
    if (!unusedNew(lead)) return '';
    const destination = sourcedLinkedInDestination(lead);
    const body = (lead.draft.channel === 'linkedin' ? lead.draft.body : '') || lead.suggestions?.linkedin_body || '';
    return destination && body.trim() ? destination.trim().toLowerCase() : '';
}

export function countReadyReserves(leads: Prospect[]) {
    const emails = new Set<string>(), linkedins = new Set<string>();
    for (const lead of leads) {
        const email = emailReadyDestination(lead);
        if (email) emails.add(email);
        const linkedin = linkedinReadyDestination(lead);
        if (linkedin) linkedins.add(linkedin);
    }
    return { email: emails.size, linkedin: linkedins.size };
}

export function reserveLabel(channel: 'email' | 'linkedin', count: number) {
    const target = channel === 'email' ? EMAIL_RESERVE_TARGET : LINKEDIN_RESERVE_TARGET;
    return `Unused ${channel === 'email' ? 'email' : 'LinkedIn'} drafts: ${count} / ${target}`;
}
