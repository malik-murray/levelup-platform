import { eligibleForEmailReview, inspectEmail, requestEmailReview, reviewerPassed, sameEmail } from './sales-email-review';
import type { Draft, Prospect } from './sales';

const prospect: Pick<Prospect, 'stage' | 'approved_at' | 'touches' | 'replied_at'> = {
    stage: 'new', approved_at: null, touches: [], replied_at: null,
};
const draft: Draft = {
    channel: 'email', destination: 'hello@example.test', subject: 'Complete more estimates without adding overhead?',
    body: 'Hi,\n\nWould you be open to a short conversation?\n\nIf you prefer no further emails, reply no thanks.',
};
const now = '2026-12-30T19:00:00Z';
test('local pass cannot become semantic or human approval', () => {
    const review = requestEmailReview(prospect, draft, draft.destination, true, now);
    expect(review.status).toBe('pending');
    expect(reviewerPassed(review, draft)).toBe(false);
    expect(prospect.approved_at).toBeNull();
});
test('approved, replied and closed drafts are excluded', () => {
    for (const p of [{...prospect, approved_at: now}, {...prospect, replied_at: now}, {...prospect, stage: 'skipped' as const},
        {...prospect, touches: [{...draft, at: now, approved_at: now}]}]) {
        expect(eligibleForEmailReview(p)).toBe(false);
        expect(() => requestEmailReview(p, draft, draft.destination, true, now)).toThrow();
    }
});
test('local normalization preserves original, recipient and substantive message', () => {
    const input = {...draft, subject: ' '+draft.subject+' ', body: draft.body+'  '};
    const result = requestEmailReview(prospect, input, draft.destination, true, now);
    expect(result.original).toEqual(input);
    expect(result.candidate).toEqual(draft);
    expect(input.subject).not.toBe(draft.subject);
});
test('wrong recipient, deceptive subject and placeholders are blockers', () => {
    const result = inspectEmail({...draft, subject: 'Re: [name]', destination: 'wrong@example.test'}, draft.destination, true);
    expect(result.filter(c => c.severity === 'block').map(c => c.code)).toEqual(expect.arrayContaining(['destination','misleading-thread','placeholder']));
});
test('score and review must bind exact current draft and cannot survive edits', () => {
    const pending = requestEmailReview(prospect, draft, draft.destination, true, now);
    const reviewed = {...pending, status: 'reviewed' as const, semantic: {reviewedAt: now, score: 94, rationale: 'Verified source and reviewed copy.', draft}};
    expect(reviewerPassed(reviewed, draft)).toBe(true);
    expect(reviewerPassed(reviewed, {...draft, subject: 'New subject'})).toBe(false);
    expect(sameEmail(draft, {...draft, destination: 'another@example.test'})).toBe(false);
    expect(reviewerPassed({...reviewed, semantic: {...reviewed.semantic, score: 89}},draft)).toBe(false);
});
test('missing opt-out prevents a ready review', () => {
    expect(requestEmailReview(prospect, {...draft, body:'Would you be open to a call?'}, draft.destination, true, now).status).toBe('needs_attention');
});
