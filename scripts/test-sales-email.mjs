import test from 'node:test';
import assert from 'node:assert/strict';
import { outcomeEmailDraft } from '../src/lib/levelupos/sales-email.ts';
const sender = 'founder@example.com';
const destination = 'buyer@example.org';
function prospect(title, role, detail, subject = '', body = '') {
  return { title, suggestions: {email_subject: subject, email_body: body}, research_evidence: {
    job: {title: role, detail}, contact: {direct_buyer:true, buyer:'Jane Doe', destination}
  }};
}
test('legacy proposal copy sells competitive proposals without asserting losses', () => {
  const d = outcomeEmailDraft(prospect('Example Architecture', 'Proposal Coordinator', 'Collects technical contributions and tracks deadlines'), destination, sender);
  assert.match(d.subject, /More competitive proposals.*Example Architecture/);
  assert.match(d.body, /Hi Jane,/);
  assert.match(d.body, /Proposal Coordinator opening/);
  assert.match(d.body, /proposal contributions/);
  assert.match(d.body, /protecting billable time/);
  assert.match(d.body, /throughput by 30%/);
  assert.match(d.body, /15-minute conversation/);
  assert.match(d.body, /no further emails/);
  assert.doesNotMatch(d.body, /20-minute|guarantee/i);
});
test('different duties within one industry receive different financial angles', () => {
  const proposal = outcomeEmailDraft(prospect('Example Builders', 'Proposal Coordinator','Collects proposal contributions'),destination,sender);
  const estimator = outcomeEmailDraft(prospect('Example Builders', 'Estimator','Tracks bid scope changes'),destination,sender);
  assert.notEqual(proposal.subject, estimator.subject);
  assert.match(estimator.body,/protecting project margins/);
  const dispatch = outcomeEmailDraft(prospect('Example HVAC','Dispatcher','Coordinates work orders'),destination,sender);
  assert.match(dispatch.body,/billable service work/);
  const intake = outcomeEmailDraft(prospect('Example Law','Intake Coordinator','Schedules consultations'),destination,sender);
  assert.match(intake.body,/prospective clients/);
});
test('keeps newer personalized research copy and opt-out, does not guess buyer names', () => {
  const body = 'Hi, Example Firm’s Proposal Coordinator opening caught my eye. More competitive proposals and less deadline pressure could help protect billable time. Open to a 15-minute conversation?';
  const p = prospect('Example Firm LLC','Proposal Coordinator','Tracks contributions','More competitive proposals',body);
  const d = outcomeEmailDraft(p,destination,sender);
  assert.equal(d.subject,'More competitive proposals');
  assert.ok(d.body.startsWith(body));
  assert.match(d.body,/no further emails/);
  const legacy = prospect('Other Firm','Proposal Coordinator','Tracks contributions','','Old draft');
  assert.match(outcomeEmailDraft(legacy,'general@example.org',sender).body,/^Hi,/);
});

test('HVAC estimate follow-up is not mistaken for construction bidding', () => {
  const p = prospect('Example HVAC','Service Coordinator','Tracks estimate follow-up and incoming customer calls');
  p.research_evidence.sector = 'HVAC';
  const d = outcomeEmailDraft(p,destination,sender);
  assert.match(d.body,/booking more work/);
  assert.doesNotMatch(d.body,/bid requirements/);
});
