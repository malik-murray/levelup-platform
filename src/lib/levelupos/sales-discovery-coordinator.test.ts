/** @jest-environment node */
import {
    assignParallelDiscoveryWorkers, planCentralIngest, qualifyDiscoveryResults, type DiscoveryWorkerResult,
} from './sales-discovery-coordinator';
import { sectors } from './sales-research';

const now = new Date('2026-12-31T18:00:00Z');

function fixture(overrides: {
    firm: string; website: string; practice: string; location: string; state: string;
    email: string; teamCount?: number; countType?: 'attorneys' | 'employees';
}): { candidate: Record<string, unknown>; retrieved: string[]; opened: string[] } {
    const root = overrides.website;
    const manualUrl = root + '/workflow';
    const growthUrl = root + '/news';
    const teamUrl = root + '/team';
    const contactUrl = root + '/contact';
    const candidate = {
        firm_name: overrides.firm, website: root, location: overrides.location, state: overrides.state,
        practice: overrides.practice, consumer_facing: true, job: null,
        team: { url: teamUrl, count: overrides.teamCount ?? 12, count_type: overrides.countType ?? 'employees', detail: 'Official team page lists the staff count.' },
        contact: { url: contactUrl, buyer: 'Office Manager', channel: 'email', destination: overrides.email,
            direct_buyer: true, detail: 'Official contact page publishes the office manager business email.' },
        software: { name: 'Clio', url: manualUrl, detail: 'Official workflow page names the scheduling tool.' },
        hypothesis: 'Connect consultation scheduling and lead tracking to reduce duplicate entry.',
        blocker: 'Confirm the existing intake and practice-management tools.',
        sales: {
            email_subject: 'Intake workflow question',
            email_body: 'Hi, I noticed your team handles consultation scheduling and lead tracking. Would a short workflow conversation be helpful next week? Malik, Level Up Solutions',
            linkedin_body: 'I noticed your consultation scheduling workflow. Would it be useful to compare intake handoffs?',
            phone_body: 'Hi, this is Malik from Level Up Solutions. May I ask who manages consultation scheduling?',
            discovery_question: 'How are consultation bookings transferred after the first call?',
            objection: 'We already have software.',
            objection_response: 'I would first look at the handoff inside the existing tools.',
        },
        opportunity: {
            discovery: { category: 'official_workflow', url: manualUrl },
            signals: [
                { kind: 'manual_workflow', url: manualUrl, detail: 'Staff manually enter consultation information into a spreadsheet.', observed_date: '' },
                { kind: 'expansion', url: growthUrl, detail: 'Firm announced a second office this month.', observed_date: '2026-12-15' },
            ],
            workflow: { url: manualUrl, detail: 'Staff manually enter consultation information into a spreadsheet.' },
            impact: { url: manualUrl, detail: 'Official workflow describes 20 consultations per day.', mechanism: 'Save staff time coordinating consultation scheduling.', metric: '20 consultations per day' },
        },
    };
    const urls = [manualUrl, growthUrl, teamUrl, contactUrl];
    return { candidate, retrieved: urls, opened: urls };
}

function resultFor(sector: 'Law' | 'HVAC' | 'AEC', batchId: string, candidate: Record<string, unknown>, urls: { retrieved: string[]; opened: string[] }): DiscoveryWorkerResult {
    return { workerId: 'discovery:' + sector.toLowerCase(), sector, batchId, candidates: [candidate], retrieved: urls.retrieved, opened: urls.opened };
}

test('assigns independent read-only workers for Law, HVAC and AEC', () => {
    const plan = assignParallelDiscoveryWorkers('2026-12-31', 300);
    expect(plan.ingest).toBe('centralized');
    expect(plan.qualification).toBe('vetOpportunityCandidate');
    expect(plan.workers.map(worker => worker.sector)).toEqual([...sectors]);
    expect(plan.workers.every(worker => worker.readOnly && worker.writesDatabase === false)).toBe(true);
    expect(plan.workers.every(worker => worker.batches.length > 0 && worker.batches.every(batch => batch.sector === worker.sector))).toBe(true);
    const ids = plan.workers.flatMap(worker => worker.batches.map(batch => batch.id));
    expect(new Set(ids).size).toBe(ids.length);
});

test('qualifies parallel worker results centrally with the existing V2 gate and drops duplicates', () => {
    const law = fixture({ firm: 'Fictional Law Firm', website: 'https://law.example.com', practice: 'family law', location: 'Alexandria, VA', state: 'VA', email: 'office@law.example.com' });
    const hvac = fixture({ firm: 'Fictional HVAC Co', website: 'https://hvac.example.com', practice: 'HVAC service', location: 'Richmond, VA', state: 'VA', email: 'dispatch@hvac.example.com' });
    hvac.candidate.opportunity = {
        ...(hvac.candidate.opportunity as Record<string, unknown>),
        signals: [
            { kind: 'manual_workflow', url: 'https://hvac.example.com/workflow', detail: 'Dispatchers manually book service calls and send estimate follow-up.', observed_date: '' },
            { kind: 'expansion', url: 'https://hvac.example.com/news', detail: 'Company announced a second location this month.', observed_date: '2026-12-15' },
        ],
        workflow: { url: 'https://hvac.example.com/workflow', detail: 'Dispatchers manually book service calls and send estimate follow-up.' },
        impact: { url: 'https://hvac.example.com/workflow', detail: 'Official workflow describes 20 service bookings per day.', mechanism: 'Save dispatcher time coordinating service calls.', metric: '20 service bookings per day' },
    };
    const duplicateLaw = fixture({ firm: 'Fictional Law Firm Two', website: 'https://law.example.com', practice: 'family law', location: 'Alexandria, VA', state: 'VA', email: 'office@law.example.com' });
    const weak = fixture({ firm: 'Unverified Firm', website: 'https://weak.example.com', practice: 'family law', location: 'Alexandria, VA', state: 'VA', email: 'office@weak.example.com' });
    weak.opened = weak.opened.filter(url => !url.endsWith('/contact'));
    const qualification = qualifyDiscoveryResults([
        resultFor('Law', 'law-1', law.candidate, law),
        resultFor('HVAC', 'hvac-1', hvac.candidate, hvac),
        resultFor('Law', 'law-2', duplicateLaw.candidate, duplicateLaw),
        resultFor('Law', 'law-3', weak.candidate, weak),
        { workerId: 'discovery:aec', sector: 'AEC', batchId: 'aec-1', candidates: [law.candidate], retrieved: law.retrieved, opened: law.opened },
    ], now);
    expect(qualification.screened).toBe(5);
    expect(qualification.qualified.map(row => row.domain).sort()).toEqual(['hvac.example.com', 'law.example.com']);
    expect(qualification.duplicates).toHaveLength(1);
    expect(qualification.rejected.map(row => row.reason)).toEqual(expect.arrayContaining(['Wrong sector']));
    expect(qualification.qualified.every(row => (row.evidence.opportunity?.version === 2) && row.evidence.score >= 5)).toBe(true);
});

test('plans one serialized ingest after centralized qualification and never asks workers to write', () => {
    const law = fixture({ firm: 'Fictional Law Firm', website: 'https://law.example.com', practice: 'family law', location: 'Alexandria, VA', state: 'VA', email: 'office@law.example.com' });
    const ingest = planCentralIngest(qualifyDiscoveryResults([resultFor('Law', 'law-1', law.candidate, law)], now));
    expect(ingest).toMatchObject({ writes: 'centralized', serialized: true, rpc: 'levelupos_sales_refill', screened: 1, rejected: 0, duplicates: 0 });
    expect(ingest.rows).toHaveLength(1);
    expect(assignParallelDiscoveryWorkers('2026-12-31').workers.every(worker => worker.writesDatabase === false)).toBe(true);
});
