import type { Draft, Prospect } from './sales';

export type ReviewCheck = { code: string; severity: 'block' | 'review'; message: string };
export type EmailReview = {
    schema: 1;
    status: 'pending' | 'needs_attention' | 'reviewed';
    requestedAt: string;
    original: Draft;
    candidate: Draft;
    checks: ReviewCheck[];
    semantic?: { reviewedAt: string; score: number; rationale: string; draft: Draft; rubric?: ReviewRubric };
};

export const rubricKeys = ['accuracy','relevance','subject','clarity','mechanics','appeal','value','credibility','cta','compliance'] as const;
export type ReviewRubric = Record<typeof rubricKeys[number],number>;
export function validRubric(rubric: ReviewRubric | undefined) {
    return !!rubric && rubricKeys.every(key=>Number.isInteger(rubric[key]) && rubric[key]>=0 && rubric[key]<=10) && rubric.accuracy===10 && rubric.compliance===10;
}
export function rubricScore(rubric: ReviewRubric) { return rubricKeys.reduce((sum,key)=>sum+rubric[key],0); }

export function verifiedEmailDestination(p: Pick<Prospect,'research_evidence'>): string {
    const e=p.research_evidence;
    if(e?.contact?.channel==='email' && e.contact.url?.startsWith('https://')) return e.contact.destination;
    if(e?.alternatives?.email?.source?.startsWith('https://')) return e.alternatives.email.destination;
    return '';
}

export function eligibleForEmailReview(p: Pick<Prospect, 'stage' | 'approved_at' | 'touches' | 'replied_at'>) {
    return p.stage === 'new' && !p.approved_at && !p.replied_at && p.touches.length === 0;
}

export function sameEmail(a: Draft, b: Draft) {
    return !!a && !!b && a.channel === 'email' && b.channel === 'email' && a.destination === b.destination &&
        a.subject === b.subject && a.body === b.body;
}

// Conservative local edits only. No generated factual claims, contact changes, or semantic score.
export function normalizeEmail(draft: Draft): Draft {
    return {
        ...draft,
        subject: draft.subject.trim(),
        body: draft.body.replace(/\r\n/g, '\n').split('\n').map(line => line.trimEnd()).join('\n').replace(/\n{4,}/g, '\n\n\n').trim(),
    };
}

export function inspectEmail(draft: Draft, verifiedDestination: string, hasEvidence: boolean): ReviewCheck[] {
    const checks: ReviewCheck[] = [];
    const add = (code: string, severity: ReviewCheck['severity'], message: string) => checks.push({ code, severity, message });
    if (draft.channel !== 'email') add('channel', 'block', 'Only email drafts can be reviewed.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.destination) ||
        draft.destination.trim().toLowerCase() !== verifiedDestination.trim().toLowerCase())
        add('destination', 'block', 'Confirm the published recipient address.');
    if (!draft.subject.trim() || /[\r\n]/.test(draft.subject) || draft.subject.length > 120)
        add('subject', 'block', 'Use a single subject line of at most 120 characters.');
    if (/^(?:re|fw|fwd):/i.test(draft.subject.trim())) add('misleading-thread', 'block', 'Do not imply a previous email conversation.');
    if (!draft.body.trim() || draft.body.length > 5000) add('body', 'block', 'Provide a complete message within 5,000 characters.');
    if (/\[[^\]\n]+\]|\{\{[^}]+\}\}/.test(draft.subject + '\n' + draft.body))
        add('placeholder', 'block', 'Resolve template placeholders.');
    if (/\bguarantee(?:d|s)?\b|\brisk[- ]free\b/i.test(draft.subject + '\n' + draft.body))
        add('unsupported-promise', 'review', 'Verify or remove absolute promises; use conditional benefits instead.');
    if (!/\b(?:open to|would you|could we|can we|interested in|time to|schedule|walkthrough|conversation|call|reply)\b/i.test(draft.body))
        add('cta', 'review', 'Check for one clear, low-pressure next step.');
    if (!/no further emails|opt.out|unsubscribe|to opt out/i.test(draft.body))
        add('opt-out', 'block', 'Include a clear opt-out instruction.');
    if (!hasEvidence) add('evidence', 'block', 'Confirm company-specific claims before passing semantic review.');
    if (/https?:\/\//i.test(draft.body)) add('links', 'review', 'Verify any included links; local checks do not fetch them.');
    if (!/\b(?:more|less|save|protect|reduce|grow|avoid|increase|reclaim|without|fewer|turn|keep|win)\b/i.test(draft.subject))
        add('outcome', 'review', 'Assess whether the subject communicates a desirable business outcome.');
    return checks;
}

export function requestEmailReview(p: Pick<Prospect, 'stage' | 'approved_at' | 'touches' | 'replied_at'>, draft: Draft,
    verifiedDestination: string, hasEvidence: boolean, now: string): EmailReview {
    if (!eligibleForEmailReview(p) || draft.channel !== 'email') throw new Error('Only untouched, unapproved first-outreach emails can be reviewed.');
    const candidate = normalizeEmail(draft);
    const checks = inspectEmail(candidate, verifiedDestination, hasEvidence);
    return { schema: 1, status: checks.some(c => c.severity === 'block') ? 'needs_attention' : 'pending',
        requestedAt: now, original: {...draft}, candidate, checks };
}

// Trusted worker result: never approve, send, change a recipient or silently accept a stale result.
export function completeEmailReview(review: EmailReview, proposed: Draft, verifiedDestination: string, hasEvidence: boolean,
    rubric: ReviewRubric, rationale: string, now: string): EmailReview {
    if (review.schema!==1 || !['pending','needs_attention'].includes(review.status) || proposed.destination!==review.original.destination || !rationale.trim())
        throw new Error('Invalid or stale semantic result.');
    const candidate=normalizeEmail(proposed);
    const checks=inspectEmail(candidate,verifiedDestination,hasEvidence);
    const score=validRubric(rubric)?rubricScore(rubric):0;
    const passed=score>=90 && !checks.some(c=>c.severity==='block');
    return {...review,candidate,checks,status:passed?'reviewed':'needs_attention',semantic:{reviewedAt:now,score,rationale:rationale.trim().slice(0,1500),draft:candidate,rubric}};
}

// A paid-model-free local check cannot grant a semantic pass. The separate
// reviewer must bind review evidence to the exact current draft.
export function reviewerPassed(review: EmailReview | undefined, draft: Draft) {
    return !!review && review.schema === 1 && review.status === 'reviewed' &&
        Array.isArray(review.checks) && !review.checks.some(c => !c || c.severity === 'block') &&
        !!review.semantic && Number.isFinite(review.semantic.score) &&
        review.semantic.score >= 90 && review.semantic.score <= 100 && validRubric(review.semantic.rubric) && rubricScore(review.semantic.rubric!)===review.semantic.score &&
        typeof review.semantic.rationale === 'string' && !!review.semantic.rationale.trim() && sameEmail(review.semantic.draft, draft) &&
        sameEmail(review.candidate, draft);
}
