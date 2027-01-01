// Run with Node 22.18+ (native TypeScript stripping): node --test scripts/test-sales-domain.mjs
import { register } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';

register(new URL('./node-ts-resolve.mjs', import.meta.url));
const {
    parseSalesImport, parseAction, changesFor, canApprove, followUpAt, metrics, firmKey, nextStages,
} = await import('../src/lib/levelupos/sales.ts');
const { requestEmailReview, completeEmailReview, reviewerPassed } = await import('../src/lib/levelupos/sales-email-review.ts');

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
const reviewRubric = { accuracy: 10, relevance: 10, subject: 10, clarity: 9, mechanics: 9, appeal: 9, value: 9, credibility: 9, cta: 10, compliance: 10 };
const reviewDraft = {
    channel: 'email', destination: base.recipient, subject: 'Reduce intake delays without adding overhead?',
    body: 'Would you be open to a short conversation about the intake workflow?\n\nIf you prefer no further emails, reply no thanks.',
};
const readyForApproval = () => {
    const lead = {
        ...make(),
        draft: { ...reviewDraft },
        research_evidence: { contact: { channel: 'email', destination: base.recipient, url: 'https://example.com/contact' } },
    };
    const pending = requestEmailReview(lead, lead.draft, base.recipient, true, t0);
    const reviewed = completeEmailReview(pending, lead.draft, base.recipient, true, reviewRubric, 'Fixture review of the exact synthetic draft.', t0);
    if (!reviewerPassed(reviewed, lead.draft)) throw new Error('Fixture email review did not pass.');
    return { ...lead, suggestions: { ...lead.suggestions, email_review: reviewed } };
};
const approvedContact = () => apply(apply(readyForApproval(), { kind: 'approve' }), { kind: 'record_contact' });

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
    const unreviewed = make();
    assert.throws(() => apply(unreviewed, { kind: 'approve' }), /Email Review Agent/);
    const initial = readyForApproval();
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
    const approved = apply(readyForApproval(), { kind: 'approve' });
    assert.equal(metrics([approved], Date.parse(t0)).contacted, 0);
    assert.equal(followUpAt(approved), null);
    const contacted = apply(approved, { kind: 'record_contact' });
    assert.equal(contacted.stage, 'contacted');
    assert.equal(contacted.touches[0].body, reviewDraft.body);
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


test('package catalog and recovered-capacity ROI use reproducible math', async () => {
    const { servicePackages, newDealPlan, roi } = await import('../src/lib/levelupos/sales.ts');
    assert.deepEqual(servicePackages.map(p => [p.setup, p.monthly]), [[2500,250],[5000,500],[10000,900]]);
    const plan = { ...newDealPlan(), weekly_hours: 15, hourly_cost: 35, weeks: 48, realization: 60, other_annual_cost: 500 };
    const result = roi(plan);
    assert.equal(result.annual, 15120);
    assert.equal(result.firstYear, 11500);
    assert.equal(result.net, 3620);
    assert.ok(Math.abs(result.returnPct - 31.47826) < 0.001);
    assert.equal(roi(newDealPlan()).payback, null);
});
test('deal plans can be saved only in active post-reply stages, with approval reset', async () => {
    const { newDealPlan } = await import('../src/lib/levelupos/sales.ts');
    const plan = {...newDealPlan(), approved_at: t0, approved_text: 'forged'};
    const initial = make();
    assert.throws(() => apply(initial, { kind: 'save_deal', plan }));
    const discovery = apply(approvedContact(), { kind: 'stage', stage: 'discovery' });
    const parsed = parseAction({ id: discovery.id, version: discovery.version, action: { kind: 'save_deal', plan } });
    assert.equal(parsed.action.plan.approved_at, null);
    assert.equal(parsed.action.plan.approved_text, null);
    const saved = apply(discovery, parsed.action);
    assert.equal(saved.deal_plan.package_id, 'growth');
    assert.equal(saved.deal_plan.approved_at, null);
    assert.throws(() => apply(saved, { kind: 'approve_deal' }));
    assert.throws(() => apply(saved, { kind: 'stage', stage: 'proposal' }));
    const closed = apply(saved, { kind: 'stage', stage: 'opt_out' });
    assert.throws(() => apply(closed, parsed.action));
});
test('approved proposal is an exact text snapshot; editing invalidates approval', async () => {
    const { newDealPlan, proposalText } = await import('../src/lib/levelupos/sales.ts');
    const discovery = apply(approvedContact(), { kind: 'stage', stage: 'discovery' });
    const plan = { ...newDealPlan(), problem: 'Manually triaged calls', buyer: 'Owner', success: 'Route 95% of test inquiries', next_action: 'Review pilot next Tuesday' };
    const saved = apply(discovery, { kind: 'save_deal', plan });
    const approved = apply(saved, { kind: 'approve_deal' });
    assert.equal(approved.deal_plan.approved_at, t0);
    assert.equal(approved.deal_plan.approved_text, proposalText(discovery.title, saved.deal_plan));
    assert.match(approved.deal_plan.approved_text, /No ROI estimate supplied/);
    const proposed = apply(approved, { kind: 'stage', stage: 'proposal' });
    assert.equal(proposed.deal_plan.approved_at, t0);
    const revised = apply(proposed, { kind: 'save_deal', plan: { ...proposed.deal_plan, setup: 5200 } });
    assert.equal(revised.deal_plan.approved_text, null);
    assert.throws(() => apply(revised, { kind: 'stage', stage: 'won' }));
    const won = apply(apply(revised, { kind: 'approve_deal' }), { kind: 'stage', stage: 'won' });
    assert.equal(won.deal_plan.setup, 5200);
    assert.throws(() => apply(won, { kind: 'save_deal', plan }));
});
test('deal input rejects malformed, out-of-range, or improperly priced data', async () => {
    const { newDealPlan } = await import('../src/lib/levelupos/sales.ts');
    const { id, version } = make();
    for (const patch of [{package_id:'fake'}, {setup:-1}, {setup:5000.99}, {weekly_hours:Infinity}, {realization:101}, {weeks:0}, {scope:'a'.repeat(2001)}]) {
        assert.throws(() => parseAction({ id, version, action: { kind:'save_deal', plan:{...newDealPlan(), ...patch} } }));
    }
});
test('playbook starters stop at the close-the-loop step and require personalization', async () => {
    const { outreachStarter } = await import('../src/lib/levelupos/sales.ts');
    const first = outreachStarter(0, 'email');
    assert.match(first.body, /\[verified public hiring or workflow signal\]/);
    assert.equal(canApprove({ ...make(), draft: {...make().draft, ...first} }), false);
    assert.match(outreachStarter(4,'linkedin').body, /not follow up again/);
    assert.equal(outreachStarter(2,'phone').subject, '');
});


test('destination follows the channel and can be restored from history or evidence', async () => {
    const { knownContact, playbookDraft, validContact } = await import('../src/lib/levelupos/sales.ts');
    const lead = make();
    const linkedin = 'https://www.linkedin.com/company/fictional-p.c.';
    lead.research_evidence = { alternatives: { linkedin: {destination:linkedin,source:base.source} } };
    assert.equal(knownContact(lead, 'linkedin'), linkedin);
    lead.draft = {channel:'linkedin',destination:linkedin,...playbookDraft(0,'linkedin')};
    assert.equal(knownContact(lead, 'email'), base.recipient);
    assert.equal(canApprove(lead), true);
    lead.touches = [lead.draft];
    lead.draft = {channel:'email',destination:base.recipient,...playbookDraft(1,'email')};
    delete lead.research_evidence;
    assert.equal(knownContact(lead,'linkedin'), linkedin);
    assert.equal(canApprove(lead), true);
    for (const value of ['https://linkedin.com/jobs','https://linkedin.com.evil.test/in/name','https://linkedin.com@evil.test/in/x',base.recipient])
        assert.equal(validContact('linkedin',value), false);
});
