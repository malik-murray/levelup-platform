// Native Node TypeScript stripping. Synthetic fixtures only; no outreach.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    EMAIL_RESERVE_TARGET, LINKEDIN_RESERVE_TARGET, REFILL_DAILY_CAP,
    countReadyReserves, emailReadyDestination, linkedinReadyDestination,
} from '../src/lib/levelupos/sales-queue.ts';

const unused = {
    id: 'one', version: 1, title: 'Fixture', stage: 'new', touches: [], replied_at: null, approved_at: null,
    draft: { channel: 'email', destination: 'work@example.test', subject: 'Subject', body: 'Email body' },
    suggestions: { email_body: 'Email body', linkedin_body: 'LinkedIn body' },
    research_evidence: {
        contact: { channel: 'email', destination: 'work@example.test', url: 'https://example.test/contact' },
        alternatives: { linkedin: { destination: 'https://www.linkedin.com/in/example-person/', source: 'https://example.test/team' } },
    },
};

test('inventory targets stay 100/100 with a finite refill cap', () => {
    assert.equal(EMAIL_RESERVE_TARGET, 100);
    assert.equal(LINKEDIN_RESERVE_TARGET, 100);
    assert.equal(REFILL_DAILY_CAP, 3);
});

test('one unused prospect can count toward both sourced queues', () => {
    assert.equal(emailReadyDestination(unused), 'work@example.test');
    assert.equal(linkedinReadyDestination(unused), 'https://www.linkedin.com/in/example-person/');
    assert.deepEqual(countReadyReserves([unused, { ...unused, id: 'dup' }]), { email: 1, linkedin: 1 });
});

test('email-ready without a sourced LinkedIn destination does not count toward LinkedIn', () => {
    const emailOnly = { ...unused, research_evidence: { contact: unused.research_evidence.contact } };
    assert.equal(emailReadyDestination(emailOnly), 'work@example.test');
    assert.equal(linkedinReadyDestination(emailOnly), '');
    assert.deepEqual(countReadyReserves([emailOnly]), { email: 1, linkedin: 0 });
});

test('unsourced LinkedIn URLs and used or opted-out rows are excluded', () => {
    const unsourced = { ...unused, research_evidence: { alternatives: { linkedin: { destination: 'https://www.linkedin.com/in/example-person/', source: '' } } } };
    assert.equal(linkedinReadyDestination(unsourced), '');
    assert.equal(emailReadyDestination({ ...unused, stage: 'opt_out' }), '');
    assert.equal(linkedinReadyDestination({ ...unused, touches: [{ channel: 'email' }] }), '');
    assert.equal(linkedinReadyDestination({ ...unused, suggestions: { linkedin_body: '' }, draft: { ...unused.draft, body: 'Email body' } }), '');
});


test('reserve parity: whitespace, malformed primary, and duplicate alternate count one', () => {
    const alternate = { destination: 'verified@example.test', source: 'https://example.test/team' };
    const whitespace = { ...unused, draft: { ...unused.draft, body: '\u00a0\n\t' }, suggestions: { ...unused.suggestions, email_body: '' } };
    const fallback = { ...unused, draft: { ...unused.draft, destination: 'invalid@bad' }, research_evidence: { ...unused.research_evidence, alternatives: { email: alternate } } };
    const duplicate = { ...unused, draft: { ...unused.draft, destination: 'VERIFIED@example.test' } };
    assert.deepEqual([whitespace, fallback, duplicate].map(emailReadyDestination), ['', 'verified@example.test', 'verified@example.test']);
    assert.equal(countReadyReserves([whitespace, fallback, duplicate]).email, 1);
    assert.equal(emailReadyDestination({ ...unused, draft: { ...unused.draft, destination: 'a..b@example.test' } }), '');
    assert.equal(emailReadyDestination({ ...unused, replied_at: '2027-01-01' }), '');
});

test('LinkedIn reserve parity rejects extra paths, whitespace bodies and falls back to sourced alternate', () => {
    const alternate = unused.research_evidence.alternatives.linkedin;
    const malformed = { ...unused, draft: { ...unused.draft, channel: 'linkedin', destination: 'https://www.linkedin.com/in/example-person/extra' }, research_evidence: { contact: { channel: 'linkedin', destination: 'https://www.linkedin.com/in/another/extra', url: 'https://example.test/team' }, alternatives: { linkedin: alternate } } };
    assert.equal(linkedinReadyDestination(malformed), alternate.destination);
    assert.equal(linkedinReadyDestination({ ...malformed, draft: { ...malformed.draft, body: ' \t\uFEFF' } }), '');
    assert.equal(linkedinReadyDestination({ ...unused, research_evidence: { alternatives: { linkedin: { ...alternate, destination: 'https://www.linkedin.com/company/example/extra' } } } }), '');
    assert.equal(linkedinReadyDestination({ ...unused, stage: 'opt_out' }), '');
});
