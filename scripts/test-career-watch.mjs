import assert from 'node:assert/strict';
import { parseCareerDigest, parseCareerOpportunity, usajobsLink, CAREER_SOURCE } from '../src/lib/levelupos/career-watch.ts';
const row = { run_date: '2026-12-27', items: { source: CAREER_SOURCE, status: 'incomplete', full_coverage: false,
    coverage: 'Official pagination incomplete', reviewed_count: 3, new_count: 0, unresolved: [
        { control: '123456789', title: 'Example verification test', unresolved: 'Promotion potential unclear' },
        { control: 'https://example.org', title: 'Invalid', unresolved: 'Invalid URL' }
    ] } };
assert.equal(parseCareerDigest(row).unresolved.length, 1);
assert.equal(parseCareerDigest(row).fullCoverage, false);
assert.equal(parseCareerDigest({ ...row, items: { source: 'other' } }), null);
assert.equal(usajobsLink('123456789'), 'https://www.usajobs.gov/job/123456789');
assert.equal(usajobsLink('https://other.example'), null);
const opportunity = { usajobs_id: '123456789', deadline: '2027-01-15T23:59:00-05:00', status: 'recommended', score: 86,
  job: { source: CAREER_SOURCE, verified: true, title: 'Example', agency: 'Example', series: '2210', ladder: 'GS-13 → GS-14' },
  analysis: { source: CAREER_SOURCE, recommendation: 'Apply' } };
assert.equal(parseCareerOpportunity(opportunity).score, 86);
assert.equal(parseCareerOpportunity({ ...opportunity, job: { ...opportunity.job, verified: false } }), null);
assert.equal(parseCareerOpportunity({ ...opportunity, job: { ...opportunity.job, ladder: 'GS-13' } }), null);
assert.equal(parseCareerOpportunity({ ...opportunity, job: { ...opportunity.job, series: '0810' } }), null);
assert.equal(parseCareerOpportunity({ ...opportunity, deadline: 'unknown' }), null);
assert.equal(parseCareerOpportunity({ ...opportunity, score: 101 }).score, null);
console.log('Career watch projection tests passed');
