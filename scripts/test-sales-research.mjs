// Native Node 22.18+ TypeScript stripping. No API access, no billable searches,
// no real firms, no outreach: all provider responses and evidence are fixtures.
import test from 'node:test';
import assert from 'node:assert/strict';
import { easternClock, isMorningSlot, normalizedSource, readResearchResponse, vetCandidate,
    prioritize, researchPrompt, researchConfigFor, candidateSchema, DAILY_TARGET, MAX_TOOL_CALLS, MAX_BATCHES, SEARCH_REGIONS } from '../src/lib/levelupos/sales-research.ts';

const now = new Date('2026-12-27T13:05:00Z');
const root = 'https://example.com';
const jobUrl = root + '/careers/intake?ref=firm';
const teamUrl = root + '/team';
const contactUrl = root + '/contact';
const base = {
    firm_name: 'Fictional Law Firm', website: root, location: 'Alexandria, VA', state: 'VA', practice: 'family law', consumer_facing: true,
    job: { title: 'Client Intake Specialist', url: jobUrl, workflow: 'Schedule consultations and enter lead details in the CRM.',
        application_evidence: 'The job listing displays an Apply button.', posted_date: '2026-12-20', accepting_applications: true },
    team: { url: teamUrl, count: 12, count_type: 'employees', detail: 'Official team page lists twelve staff members.' },
    contact: { url: contactUrl, buyer: 'Office Manager', channel: 'email', destination: 'office@example.com',
        direct_buyer: true, detail: 'Official contact page publishes the office manager business email.' },
    software: { name: 'Clio', url: jobUrl, detail: 'Posting mentions Clio for tracking intake.' },
    hypothesis: 'Connect consultation scheduling and lead tracking to reduce duplicate entry.',
    blocker: 'Confirm the existing intake and practice-management tools.',
    sales: { email_subject: 'Intake workflow question', email_body: 'Hi, I noticed your intake role includes scheduling consultations and tracking lead details. Would a short workflow assessment be helpful? Malik, Level Up Solutions',
        linkedin_body: 'I noticed your intake hiring. Would it be useful to compare consultation scheduling workflows?',
        phone_body: 'Hi, this is Malik from Level Up Solutions. May I ask who manages your intake workflow?',
        discovery_question: 'How are consultation bookings transferred to the CRM?', objection: 'We already have software.',
        objection_response: 'I would first look at the handoff inside your existing tools.' },
};
function response(candidates = [base]) {
    return { status: 'completed', usage: { input_tokens: 2500, output_tokens: 1000 }, output: [
        { type: 'web_search_call', status: 'completed', action: { type: 'search', sources: [
            { type: 'url', url: jobUrl }, { type: 'url', url: teamUrl }, { type: 'url', url: contactUrl },
        ] } },
        { type: 'web_search_call', status: 'completed', action: { type: 'open_page', url: jobUrl } },
        { type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ candidates }), annotations: [] }] },
    ] };
}
const batch = () => readResearchResponse(response());
const vet = (item = base, evidence = batch()) => vetCandidate(item, evidence, now);

test('8 AM Eastern primary, 9 AM catch-up in both standard and daylight time', () => {
    assert.equal(isMorningSlot(new Date('2026-12-27T12:00:00Z')), false);
    assert.equal(isMorningSlot(new Date('2026-12-27T13:00:00Z')), true);
    assert.equal(isMorningSlot(new Date('2026-07-01T12:00:00Z')), true);
    assert.equal(isMorningSlot(new Date('2026-07-01T13:00:00Z')), true);
    assert.equal(isMorningSlot(new Date('2026-07-01T14:00:00Z')), false);
    assert.equal(isMorningSlot(new Date('2026-12-27T14:00:00Z')), true);
    assert.equal(easternClock(new Date('2026-12-28T02:00:00Z')).date, '2026-12-27');
});
test('normalizes tracking parameters and rejects unsafe or internal links', () => {
    assert.equal(normalizedSource(jobUrl + '&utm_source=x#apply'), jobUrl);
    for (const url of ['http://example.com', 'https://user:password@example.com', 'https://127.0.0.1', 'https://service.local', 'https://localhost', 'https://example.com:1234', 'javascript:alert(1)'])
        assert.equal(normalizedSource(url), null);
});
test('only completed provider responses with independent web search metadata are accepted', () => {
    const b = batch();
    assert.equal(b.candidates.length, 1); assert.equal(b.opened.has(jobUrl), true);
    assert.equal(b.retrieved.has(teamUrl), true); assert.equal(b.usage.search_calls, 2);
    assert.throws(() => readResearchResponse({ ...response(), status: 'incomplete' }));
    const noSearch = response(); noSearch.output = noSearch.output.slice(-1);
    assert.throws(() => readResearchResponse(noSearch));
    const refused = response(); refused.output[2].content = [{ type: 'refusal', refusal: 'not available' }];
    assert.throws(() => readResearchResponse(refused));
    assert.throws(() => readResearchResponse(response(Array(9).fill(base))));
});
test('a well-evidenced candidate gets a deterministic 10/10 fit score', () => {
    const lead = vet();
    assert.equal(lead.domain, 'example.com');
    assert.equal(lead.evidence.score, 10);
    assert.equal(lead.evidence.verified_at, now.toISOString());
    assert.equal(lead.evidence.contact.destination, 'office@example.com');
    assert.equal(lead.evidence.job.url, jobUrl);
    assert.equal(lead.region, 0);
    assert.equal(lead.evidence.breakdown.size, 2);
});
test('an invented or unopened job URL never passes even if written in the model answer', () => {
    assert.throws(() => vet({ ...base, job: { ...base.job, url: 'https://example.com/fake' } }));
    const b = batch(); b.opened.clear();
    assert.throws(() => vet(base, b));
    const noTeam = batch(); noTeam.retrieved.delete(teamUrl);
    assert.throws(() => vet(base, noTeam));
});
test('closed, stale, future-dated, unsupported role or vague workflow fails vetting', () => {
    for (const patch of [
        { accepting_applications: false }, { application_evidence: 'No longer accepting' },
        { posted_date: '2026-10-01' }, { posted_date: '2026-12-28' }, { posted_date: '2026-11-31' },
        { title: 'Patent Attorney' }, { workflow: 'Office position for an unspecified task' },
    ]) assert.throws(() => vet({ ...base, job: { ...base.job, ...patch } }));
    assert.equal(vet({ ...base, job: { ...base.job, posted_date: '' } }).evidence.job.posted_date, '');
});
test('team size and practice are mandatory, attorneys are not scored as employees', () => {
    assert.equal(vet({ ...base, team: { ...base.team, count_type: 'attorneys' } }).evidence.score, 8);
    assert.throws(() => vet({ ...base, team: { ...base.team, count: 31 } }));
    assert.throws(() => vet({ ...base, practice: 'Federal government contracting' }));
    assert.throws(() => vet({ ...base, consumer_facing: false }));
    const b = batch(); b.retrieved.add('https://anotherexample.com/team');
    assert.throws(() => vet({ ...base, team: { ...base.team, url: 'https://anotherexample.com/team' } }, b));
});
test('public contact destination must match the firm and sourced channel', () => {
    assert.throws(() => vet({ ...base, contact: { ...base.contact, destination: 'personal@gmail.com' } }));
    assert.throws(() => vet({ ...base, contact: { ...base.contact, channel: 'linkedin', destination: 'https://linkedin.com/fake' } }));
    assert.throws(() => vet({ ...base, contact: { ...base.contact, channel: 'other', destination: root + '/other' } }));
    assert.equal(vet({ ...base, contact: { ...base.contact, channel: 'other', destination: contactUrl, direct_buyer: false } }).evidence.score, 8);
    assert.equal(vet({ ...base, contact: { ...base.contact, channel: 'phone', destination: '703-555-0100' } }).evidence.contact.channel, 'phone');
});
test('unverified software earns no point and missing direct buyer earns no point', () => {
    const lead = vet({ ...base, contact: { ...base.contact, direct_buyer: false },
        software: { ...base.software, url: 'https://example.com/not-retrieved' } });
    assert.equal(lead.evidence.software, null);
    assert.equal(lead.evidence.score, 7);
});
test('drafts containing placeholders, links, empty bodies or guarantee claims are rejected', () => {
    for (const email_body of ['Hello [NAME], would a workflow assessment be useful?', 'See https://example.com/details for a consultation.', '', 'I guarantee savings in your workflows.'])
        assert.throws(() => vet({ ...base, sales: { ...base.sales, email_body } }));
});
test('strong fits are prioritized, then geography and score, and prompt has fixed caps', () => {
    const first = vet(), east = { ...vet(), title: 'Eastern Firm', region: 1 }, weak = { ...vet(), title: 'Weak', evidence: { ...first.evidence, score: 6 } };
    assert.deepEqual(prioritize([weak, east, first]).map(x => x.title), [first.title, east.title, weak.title]);
    assert.equal(DAILY_TARGET, 20); assert.equal(MAX_BATCHES, SEARCH_REGIONS.length); assert.equal(MAX_TOOL_CALLS, 20);
    assert.match(researchPrompt(SEARCH_REGIONS[0], '2026-12-27'), /Quality over quantity/);
    assert.equal(candidateSchema.additionalProperties, false);
});

test('research is disabled by default, production cron is owner-configured, preview requires the exact isolated DB host', () => {
    assert.equal(researchConfigFor({}).scheduled, false);
    const env = { LEVELUPOS_SALES_RESEARCH_ENABLED: 'true', LEVELUPOS_SALES_RESEARCH_OWNER_ID: '00000000-0000-4000-8000-000000000001',
        NEXT_PUBLIC_SUPABASE_URL: 'https://preview.example.com', SUPABASE_SERVICE_ROLE_KEY: 'fixture', OPENAI_API_KEY: 'fixture', CRON_SECRET: 'fixture' };
    assert.equal(researchConfigFor({ ...env, VERCEL_ENV: 'production' }).scheduled, true);
    assert.equal(researchConfigFor({ ...env, VERCEL_ENV: 'preview' }).scheduled, false);
    assert.equal(researchConfigFor({ ...env, VERCEL_ENV: 'preview', LEVELUPOS_SALES_RESEARCH_PREVIEW_DB_HOST: 'wrong.example.com' }).preview, false);
    assert.equal(researchConfigFor({ ...env, VERCEL_ENV: 'preview', LEVELUPOS_SALES_RESEARCH_PREVIEW_DB_HOST: 'preview.example.com' }).preview, true);
    assert.equal(researchConfigFor({ ...env, VERCEL_ENV: 'production', OPENAI_API_KEY: '' }).scheduled, false);
    assert.equal(researchConfigFor({ ...env, VERCEL_ENV: 'production', LEVELUPOS_SALES_RESEARCH_OWNER_ID: 'not-a-uuid' }).scheduled, false);
});

test('keeps alternate contact routes only with supporting retrieved sources', () => {
    const linkedin = 'https://www.linkedin.com/company/example';
    const candidate = source => vet({...base,contact:{...base.contact,linkedin,linkedin_source:source}});
    assert.equal(candidate(contactUrl).evidence.alternatives.linkedin.destination, linkedin);
    assert.equal(candidate(root+'/unseen').evidence.alternatives.linkedin, undefined);
});


test('every sector uses company-specific outcome-first outreach with evidence and truthful financial framing', () => {
    for (const sector of ['Law', 'HVAC', 'AEC']) {
        const prompt = researchPrompt(SEARCH_REGIONS[0], '2026-12-29', sector);
        assert.match(prompt, /EVERY qualified prospect/);
        assert.match(prompt, /prospect's desired business outcome/);
        assert.match(prompt, /exact hiring role and a concrete sourced responsibility/);
        assert.match(prompt, /Never invent revenue, costs, savings or ROI/);
        assert.match(prompt, /increased throughput by 53%/);
        assert.match(prompt, /15-minute conversation next week/);
        assert.match(prompt, /rewrite generic or unsupported drafts/);
        assert.match(prompt, /distinct outcome-led LinkedIn message/);
        assert.match(prompt, /natural phone script/);
        assert.match(prompt, /specific time or financial opportunity/);
        assert.match(prompt, /Do not send anything/);
    }
});

const {vetOpportunityCandidate,prioritizeOpportunities} = await import('../src/lib/levelupos/sales-research.ts');
const manualUrl=root+'/workflow';
const growthUrl=root+'/news';
const expandedBatch=()=> {
    const b=batch();
    for(const url of [manualUrl,growthUrl,teamUrl,contactUrl]){b.retrieved.add(url);b.opened.add(url);}
    return b;
};
const opportunityBase={
    ...base,job:null,
    software:{name:'Clio',url:manualUrl,detail:'Official workflow page names Clio.'},
    opportunity:{
        discovery:{category:'official_workflow',url:manualUrl},
        signals:[
            {kind:'manual_workflow',url:manualUrl,detail:'Staff manually enter consultation information into a spreadsheet.',observed_date:''},
            {kind:'expansion',url:growthUrl,detail:'Firm announced a second office this month.',observed_date:'2026-12-15'}
        ],
        workflow:{url:manualUrl,detail:'Staff manually enter consultation information into a spreadsheet.'},
        impact:{url:manualUrl,detail:'Official workflow describes 20 consultations per day.',mechanism:'Save staff time coordinating consultation scheduling.',metric:'20 consultations per day'}
    }
};
const vet2=(raw=opportunityBase,b=expandedBatch())=>vetOpportunityCandidate(raw,b,now);
test('v2 validates non-hiring signals without inventing a job and scores 10 with corroboration',()=>{
    const e=vet2().evidence;
    assert.equal(e.opportunity.version,2);
    assert.equal(e.opportunity.discovery.category,'official_workflow');
    assert.equal(e.job.application,'');
    assert.equal(e.job.title,'manual workflow');
    assert.equal(e.score,10);
    assert.deepEqual(e.opportunity.breakdown,{pain:3,impact:2,urgency:2,size:1,contact:1,feasibility:1});
    assert.throws(()=>vet(opportunityBase));
});
test('v2 refuses unverified signals, duplicate sources and unsupported urgency',()=>{
    const input=opportunityBase.opportunity;
    assert.throws(()=>vet2({...opportunityBase,opportunity:{...input,discovery:{category:'directory',url:'https://unseen.example.com/list'}}}));
    const b=expandedBatch();b.opened.delete(growthUrl);
    assert.throws(()=>vet2(opportunityBase,b));
    for (const signals of [
        [input.signals[0],{...input.signals[1],url:manualUrl}],
        [input.signals[0],{...input.signals[1],observed_date:''}],
        [input.signals[0],{...input.signals[1],observed_date:'2026-08-01'}],
        [input.signals[0],{...input.signals[1],observed_date:'2027-01-01'}],
        [input.signals[0],{...input.signals[1],kind:'hiring'}]
    ]) assert.throws(()=>vet2({...opportunityBase,opportunity:{...input,signals}}));
});
test('v2 preserves size, official workflow, public email and source gates',()=>{
    assert.throws(()=>vet2({...opportunityBase,team:{...base.team,count:800}}));
    assert.throws(()=>vet2({...opportunityBase,contact:{...base.contact,channel:'phone',destination:'703-555-0100'}}));
    assert.throws(()=>vet2({...opportunityBase,contact:{...base.contact,destination:'recruitment@example.com'}}));
    const b=expandedBatch();b.opened.delete(contactUrl);
    assert.throws(()=>vet2(opportunityBase,b));
    assert.throws(()=>vet2({...opportunityBase,opportunity:{...opportunityBase.opportunity,workflow:{url:manualUrl,detail:'Firm has a pleasant modern office interior.'}}}));
});
test('v2 general mail, single undated signal, no metric or software earn fewer points',()=>{
    const e=vet2({...opportunityBase,contact:{...base.contact,direct_buyer:false},software:{name:'',url:'',detail:''},
      opportunity:{...opportunityBase.opportunity,signals:[opportunityBase.opportunity.signals[0]],impact:{...opportunityBase.opportunity.impact,metric:''}}}).evidence;
    assert.equal(e.score,5);
    assert.equal(e.opportunity.breakdown.urgency,0);
});
test('v2 supports verified hiring as a signal and keeps job source',()=>{
    const e=vet2({...base,opportunity:{...opportunityBase.opportunity,signals:[{kind:'hiring',url:jobUrl,detail:base.job.workflow,observed_date:base.job.posted_date}]}}).evidence;
    assert.equal(e.job.title,base.job.title);
    assert.equal(e.opportunity.signals[0].kind,'hiring');
    assert.throws(()=>vet2({...base,job:{...base.job,accepting_applications:false},opportunity:opportunityBase.opportunity}));
});
test('v2 direct buyers rank first within threshold before regional tie-breaks',()=>{
    const a=vet2(), b={...a,title:'General office',region:0,evidence:{...a.evidence,contact:{...a.evidence.contact,direct_buyer:false}}};
    assert.equal(prioritizeOpportunities([b,{...a,region:2}])[0].title,a.title);
});
