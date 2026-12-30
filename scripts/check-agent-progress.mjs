import assert from 'node:assert/strict';
import { vetCandidate, planSearch, researchPrompt } from '../src/lib/levelupos/sales-research.ts';
import { measure } from '../src/lib/levelupos/usage-server.ts';
const url = 'https://business.example.com/jobs';
const batch = { retrieved: new Set([url]), opened: new Set([url]) };
const now = new Date('2026-12-28T17:00:00Z');
const fields = 'This is a sufficiently long test message for a discovery call.';
for (const [sector, practice, job, workflow, count] of [
  ['Law', 'family law', 'intake specialist', 'schedule consultations', 8],
  ['HVAC', 'HVAC service', 'dispatcher', 'dispatch service calls', 19],
  ['AEC', 'civil engineering', 'proposal coordinator', 'prepare proposal drafts', 120],
]) {
  const raw = {
    firm_name: 'Example Business',
    website: url,
    location: 'Alexandria VA',
    state: 'VA',
    practice,
    consumer_facing: sector === 'Law',
    job: {
      title: job,
      url,
      workflow,
      application_evidence: 'Apply online here',
      posted_date: '2026-12-24',
      accepting_applications: true,
    },
    team: { url, count, count_type: 'employees', detail: 'Official roster' },
    contact: {
      url,
      buyer: 'Manager',
      channel: 'email',
      destination: 'hello@business.example.com',
      direct_buyer: true,
      detail: 'Published contact',
    },
    software: { name: '', detail: '' },
    hypothesis: fields,
    blocker: 'Check need',
    sales: Object.fromEntries(
      [
        'email_subject',
        'email_body',
        'linkedin_body',
        'phone_body',
        'discovery_question',
        'objection',
        'objection_response',
      ].map((k) => [k, fields]),
    ),
  };
  assert.equal(vetCandidate(raw, batch, now).evidence.sector, sector);
  assert.throws(() => vetCandidate(raw, { ...batch, opened: new Set() }, now));
  assert.throws(() => vetCandidate({ ...raw, job: { ...raw.job, posted_date: '2025-01-01' } }, batch, now));
  assert.throws(() => vetCandidate({ ...raw, team: { ...raw.team, count: 201 } }, batch, now));
  assert(researchPrompt('DMV', '2026-12-28', sector).includes(job.split(' ')[0]));
}
const plan = planSearch(
  '2026-12-28',
  Array(6).fill({ research_evidence: { practice: 'HVAC' }, stage: 'won', touches: [{}], won_at: 'today' }),
);
assert.equal(new Set(plan).size, 3);
assert.equal(plan[3], 'HVAC');
assert.equal(measure('unknown', {}).estimated_usd, null);
assert.equal(
  measure('gpt-6.2-sol', {
    usage: { input_tokens: 1000, output_tokens: 200 },
    output: [{ type: 'web_search_call' }],
  }).estimated_usd,
  0.014,
);
console.log('19 checks passed');
const {workoutEvents}=await import('../src/lib/levelupos/usage-server.ts');
const rows=workoutEvents('owner',[{model:'gpt-4o-mini',event_key:'manager:00000000-0000-4000-8000-000000000000',created_at:1704070800,input_tokens:1000,output_tokens:1000},{}])
assert.equal(rows.length,1)
assert.equal(rows[0].user_id,'owner')
assert.equal(rows[0].agent,'manager')
assert.equal(rows[0].day,'2023-12-31')
assert.equal(rows[0].estimated_usd,.00075)
assert.equal(measure('gpt-4o-mini',{usage:{},output:[]}).estimated_usd,null)
console.log('Workout metering checks passed')
