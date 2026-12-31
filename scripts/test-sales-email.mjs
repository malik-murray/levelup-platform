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
  assert.match(d.subject, /Give proposal teams more time to win work/);
  assert.match(d.body, /Hi Jane,/);
  assert.match(d.body, /Proposal Coordinator opening/);
  assert.match(d.body, /proposal contributions/);
  assert.match(d.body, /protecting billable time/);
  assert.match(d.body, /throughput by 53%/);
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
  const body = 'Hi, Example Firm’s Proposal Coordinator opening caught my eye. More competitive proposals and less deadline pressure could help protect billable time. I’ve designed and maintained systems for teams of hundreds working on programs that manage billions of dollars. One intake system I built increased throughput by 53%. Open to a 15-minute conversation?';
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

test('renewal copy leads with customer retention and preserves the refreshed draft',()=>{
  const p=prospect('Example HVAC','Dispatcher','Schedules dispatch and tracks service agreement renewals');
  p.research_evidence.sector='HVAC';
  const d=outcomeEmailDraft(p,destination,sender);
  assert.equal(d.subject,'Turn routine service visits into more renewals');
  assert.match(d.body,/hundreds.*billions.*53%/);
  p.suggestions={email_subject:'Keep loyal customers through renewal season',email_body:d.body};
  assert.equal(outcomeEmailDraft(p,destination,sender).subject,p.suggestions.email_subject);
});

import { foundingEmail } from '../src/lib/levelupos/sales-email.ts';
import { rawMail } from '../src/lib/levelupos/gmail-domain.ts';
test('offer survives regeneration and MIME delivery with escaped editable content',()=>{
  const draft = foundingEmail('Hi,\n\nA <script>alert(1)</script> & B\n\nWould a 15-minute call work?\n\nMalik Murray');
  assert.equal(foundingEmail(draft),draft);
  assert.match(draft,/No Charge and no ongoing commitment\.[\s\S]*testimonial and a referral\.[\s\S]*15-minute/);
  const raw=Buffer.from(rawMail(sender,destination,'Hello',draft,'00000000-0000-4000-8000-000000000001'),'base64url').toString();
  assert.match(raw,/multipart\/alternative/);
  const parts=[...raw.matchAll(/base64\r\n\r\n([\s\S]*?)\r\n--/g)].map(m=>Buffer.from(m[1],'base64').toString());
  assert.equal(parts[0],draft);
  assert.match(parts[1],/#F5B504.*23px.*>No Charge<\/strong>/);
  assert.match(parts[1],/&lt;script&gt;/);
  assert.doesNotMatch(parts[1],/<script>/);
});

test('saved shared template is preserved by rewrite even after owner edits credibility and offer',()=>{
  const p=prospect('Example Firm','Intake Coordinator','Schedules consultations','Personal subject','Original personal opening. Edited shared proof and offer.');
  p.suggestions.email_template_revision=3;
  const d=outcomeEmailDraft(p,destination,sender);
  assert.equal(d.subject,p.suggestions.email_subject);
  assert.equal(d.body,p.suggestions.email_body);
  assert.doesNotMatch(d.body,/decade|launch(ed)? Level Up Solutions/i);
});

test('edited free offer phrasing keeps yellow highlighting without treating free time as an offer',async()=>{
  const {offerHtml}=await import('../src/lib/levelupos/offer-html.js');
  assert.equal(offerHtml('Free up staff time.'),'');
  const html=offerHtml('A free pilot at no cost. <script>unsafe</script>');
  assert.match(html,/#F5B504.*>free pilot<\/strong>/);
  assert.match(html,/>no cost<\/strong>/);
  assert.doesNotMatch(html,/<script>/);
});
