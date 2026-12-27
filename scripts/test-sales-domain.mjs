// Run with Node 22.18+ (native TypeScript stripping): node --test scripts/test-sales-domain.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    parseSalesImport, parseAction, changesFor, canApprove, followUpAt, metrics, firmKey, nextStages,
} from '../src/lib/levelupos/sales.ts';

const base = {
    id: 'fictional-firm', category: 'prospects', rank: 1, title: 'Fictional Firm, PLLC',
    fit: '8/10', outlook: 'Buying interest unknown', reason: 'Fictional evidence', blocker: 'Confirm the process',
    source: 'https://example.com/jobs', recipient: 'hello@example.com', channel: 'Business email',
};
const suggestions = {
    email_subject: 'Intake workflow', email_body: 'Would a 20-minute workflow assessment be helpful?',
    linkedin_body: 'Can we discuss intake?', discovery_question: 'How are callbacks tracked?',
    objection: 'Already have software', objection_response: 'The goal is to complement the current system.',
};
const t0 = '2026-12-27T12:00:00.000Z';
const at = day => new Date(Date.parse(t0) + day * 86400000).toISOString();
const make = (item = { ...base, sales: suggestions }) => ({
    ...parseSalesImport({ demo: false, items: [item] })[0],
    id: '00000000-0000-4000-8000-000000000001', version: 0, stage: 'new',
    approved_at: null, touches: [], replied_at: null, discovery_at: null, won_at: null, notes: '',
    created_at: t0, updated_at: t0,
});
const apply = (lead, action, now = t0) => ({ ...lead, ...changesFor(lead, action, now) });
const approvedContact = () => apply(apply(make(), { kind: 'approve' }), { kind: 'record_contact' });

test('legacy report import preserves evidence but requires a completed draft', () => {
    const lead = make(base);
    assert.equal(lead.title, base.title);
    assert.equal(lead.source, base.source);
    assert.equal(canApprove(lead), false);
});
test('enhanced report imports both AI suggestions as unapproved drafts', () => {
    const lead = make();
    assert.equal(lead.draft.body, suggestions.email_body);
    assert.equal(lead.suggestions.linkedin_body, suggestions.linkedin_body);
    assert.equal(lead.approved_at, null);
    assert.equal(canApprove(lead), true);
});
test('rejects demo reports, bad URLs, malformed IDs, missing evidence and duplicates', () => {
    for (const input of [
        { demo: true, items: [base] }, { items: [base] },
        { demo: false, items: [{ ...base, source: 'javascript:alert(1)' }] },
        { demo: false, items: [{ ...base, source: 'https://person:password@example.com' }] },
        { demo: false, items: [{ ...base, id: '__bad id' }] },
        { demo: false, items: [{ ...base, reason: '' }] },
        { demo: false, items: [base, base] },
        { demo: false, items: [{ ...base, rank: -1 }] },
        { demo: false, items: Array(51).fill(base) },
    ]) assert.throws(() => parseSalesImport(input));
});
test('firm normalization and priority order are deterministic', () => {
    assert.equal(firmKey('Fictional Firm, PLLC'), firmKey('FICTIONAL FIRM PLLC'));
    const rows = parseSalesImport({ demo: false, items: [{ ...base, rank: 2 }, { ...base, rank: 1, id: 'second', title: 'Another firm' }] });
    assert.deepEqual(rows.map(row => row.source_id), ['second', 'fictional-firm']);
});
test('approval cannot bypass incomplete fields and editing invalidates it', () => {
    const initial = make();
    for (const patch of [{ destination: 'not an email' }, { body: '[name]' }, { subject: '' }]) {
        assert.equal(canApprove({ ...initial, draft: { ...initial.draft, ...patch } }), false);
    }
    const approved = apply(initial, { kind: 'approve' });
    assert.equal(approved.approved_at, t0);
    const edited = apply(approved, { kind: 'save_draft', draft: { ...approved.draft, body: 'New version' } });
    assert.equal(edited.approved_at, null);
    assert.equal(edited.version, 2);
    assert.throws(() => apply(edited, { kind: 'record_contact' }));
});
test('approval alone does not count as contact; actual record snapshots approval', () => {
    const approved = apply(make(), { kind: 'approve' });
    assert.equal(metrics([approved], Date.parse(t0)).contacted, 0);
    assert.equal(followUpAt(approved), null);
    const contacted = apply(approved, { kind: 'record_contact' });
    assert.equal(contacted.stage, 'contacted');
    assert.equal(contacted.touches[0].body, suggestions.email_body);
    assert.equal(contacted.touches[0].approved_at, t0);
    assert.equal(contacted.approved_at, null);
    assert.equal(contacted.draft.body, '');
    assert.equal(followUpAt(contacted), at(4));
    assert.equal(metrics([contacted], Date.parse(at(4))).due, 1);
    assert.throws(() => apply(contacted, { kind: 'record_contact' }));
});
test('follow-ups use actual touch dates, respect spacing and stop after five touches', () => {
    let lead = approvedContact();
    const prepare = current => apply(apply(current, { kind: 'save_draft', draft: { ...current.draft, subject: 'Following up', body: 'Checking in.' } }), { kind: 'approve' });
    assert.throws(() => apply(prepare(lead), { kind: 'record_contact' }, at(3)));
    lead = apply(prepare(lead), { kind: 'record_contact' }, at(10));
    assert.equal(followUpAt(lead), at(13));
    lead = apply(prepare(lead), { kind: 'record_contact' }, at(13));
    lead = apply(prepare(lead), { kind: 'record_contact' }, at(16));
    lead = apply(prepare(lead), { kind: 'record_contact' }, at(19));
    assert.equal(lead.touches.length, 5);
    assert.equal(followUpAt(lead), null);
    assert.equal(canApprove(lead), false);
});
test('replies, discovery, won and opt-outs are explicit and stop cold follow-ups', () => {
    const contacted = approvedContact();
    const replied = apply(contacted, { kind: 'stage', stage: 'replied' }, at(1));
    assert.equal(followUpAt(replied), null);
    assert.equal(replied.replied_at, at(1));
    const discovery = apply(replied, { kind: 'stage', stage: 'discovery' }, at(2));
    const won = apply(discovery, { kind: 'stage', stage: 'won' }, at(5));
    assert.deepEqual(metrics([won], Date.parse(at(10))), { new: 0, approved: 0, due: 0, contacted: 1, replied: 1, discovery: 1, won: 1 });
    const stopped = apply(contacted, { kind: 'stage', stage: 'opt_out' });
    assert.equal(followUpAt(stopped), null);
    assert.deepEqual(nextStages(stopped.stage), []);
    assert.throws(() => apply(stopped, { kind: 'approve' }));
    assert.throws(() => apply(stopped, { kind: 'stage', stage: 'new' }));
});
test('mutation parser accepts only scoped action fields and bounded data', () => {
    const { id, version } = make();
    const result = parseAction({ id, version, user_id: 'other-user', action: { kind: 'notes', notes: 'test', approved_at: t0 } });
    assert.deepEqual(result, { id, version, action: { kind: 'notes', notes: 'test' } });
    assert.throws(() => parseAction({ id, version: -1, action: { kind: 'approve' } }));
    assert.throws(() => parseAction({ id, version, action: { kind: 'send_email' } }));
    assert.throws(() => parseAction({ id, version, action: { kind: 'notes', notes: 'x'.repeat(5001) } }));
});
