import { assertPaidAllowed } from './cost-server';
import { foundingEmail } from './sales-email';
import { recordResponse } from './usage-server';
import 'server-only';
import { createHash } from 'node:crypto';
import { getServiceRoleSupabase } from '@/lib/auth/getAuthenticatedUser';
import { parseSalesImport, type ImportRow } from './sales';
import {
    candidateSchema, CANDIDATES_PER_BATCH, DAILY_TARGET, easternClock, isMorningSlot, MAX_BATCHES,
    MAX_OUTPUT_TOKENS, MAX_TOOL_CALLS, prioritize, readResearchResponse, researchConfigFor, researchPrompt,
    SEARCH_REGIONS, planSearch, type Sector, vetCandidate, type ResearchBatch, type ResearchEvidence, type ResearchRunSummary,
    type ResearchUsage, type VettedCandidate,
} from './sales-research';

export const RESEARCH_RUNS_TABLE = 'levelupos_sales_research_runs';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REQUEST_TIMEOUT_MS = 220_000;
class ResearchProviderError extends Error { constructor(public readonly code: string) { super(code); } }
type Mode = 'scheduled' | 'preview';
type ResearchRow = ImportRow & { research_domain: string; research_evidence: ResearchEvidence };

export function researchConfig() { return researchConfigFor(process.env); }
export function researchStatusFor(userId: string) {
    const config = researchConfig();
    const owner = userId === config.owner;
    return { configured: owner && config.ready, scheduled: owner && config.scheduled,
        preview: owner && config.preview, enabled: owner && config.enabled, target: DAILY_TARGET };
}

async function researchRegion(region: string, date: string, model: string, sector:Sector, meter:(body:unknown)=>Promise<void>): Promise<ResearchBatch> {
    // Fixed provider endpoint and limited public web search; no arbitrary URLs,
    // private CRM records, bearer tokens, or user data included in the prompt.
    const response = await fetch('https://api.openai.com/v1/responses', {
        method: 'POST', cache: 'no-store',
        headers: { Authorization: 'Bearer ' + process.env.OPENAI_API_KEY, 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        body: JSON.stringify({
            model, store: false, reasoning: { effort: 'low' },
            tools: [{ type: 'web_search', search_context_size: 'high' }], tool_choice: 'required',
            include: ['web_search_call.action.sources'], max_tool_calls: MAX_TOOL_CALLS, max_output_tokens: MAX_OUTPUT_TOKENS,
            text: { format: { type: 'json_schema', name: 'business_research', strict: true, schema: candidateSchema } },
            input: researchPrompt(region, date, sector),
        }),
    }).catch(async(error)=>{ await meter(null); throw error; });
    if (!response.ok) { await meter(null); throw new ResearchProviderError('provider_http_' + response.status); }
    const body:unknown=await response.json().catch(async(error)=>{await meter(null);throw error;});
    await meter(body).catch(()=>console.warn('[sales-research] usage unavailable'));
    try { return readResearchResponse(body); }
    catch { throw new ResearchProviderError('provider_output_invalid_or_incomplete'); }
}

export function toRow(candidate: VettedCandidate, rank: number, sharedTemplateApplied = false): ResearchRow {
    const e = candidate.evidence;
    // Stable firm-domain identity across days; the existing normalized-firm
    // unique key provides an additional guard against manual-report duplicates.
    const id = 'ai-firm-' + createHash('sha256').update(candidate.domain).digest('hex').slice(0, 48);
    const reason = e.location + ' · ' + e.practice + (e.opportunity ? '. Buying signal: ' + e.opportunity.signals.map(s=>s.kind.replace(/_/g,' ')+': '+s.detail).join('; ') : '. Hiring: ' + e.job.title) + '. Observed workflow: ' +
        (e.opportunity?.workflow.detail ?? e.job.detail) + '. Hypothesis (not confirmed buying intent): ' + e.hypothesis +
        '. Team: ' + e.team.count + ' ' + e.team.count_type + ' listed. Buyer/contact: ' + e.contact.buyer + '.';
    const sales = { ...candidate.sales, email_body: sharedTemplateApplied ? candidate.sales.email_body : foundingEmail(candidate.sales.email_body) };
    const row = parseSalesImport({ demo: false, items: [{
        id, category: 'prospects', rank, title: candidate.title, fit: e.score + '/10 · ' + (e.score >= 8 ? 'High priority' : 'Qualified'),
        outlook: e.opportunity ? 'Public opportunity signals checked by AI; buying interest unknown.' : 'Active hiring signal checked by AI; buying interest unknown.',
        reason: reason.slice(0, 1200), blocker: (candidate.blocker + (e.job.posted_date || e.opportunity ? '' : ' Original posting date not shown.')).slice(0, 450),
        source: e.job.url, recipient: e.contact.destination, channel: e.contact.channel, sales,
    }] })[0];
    const channel = e.contact.channel;
    // Make the preferred channel immediately reviewable, including a phone or
    // contact-form draft. Approval still requires an explicit user action.
    row.draft = { channel, destination: e.contact.destination, subject: channel === 'email' ? candidate.sales.email_subject : '',
        body: channel === 'phone' ? candidate.phone_body : channel === 'linkedin' ? candidate.sales.linkedin_body : channel === 'email' ? sales.email_body : candidate.sales.email_body };
    return { ...row, research_domain: candidate.domain, research_evidence: e };
}

export type ResearchOutcome = { skipped: true; reason: string } | { skipped: false; run: ResearchRunSummary };
export async function runDailyResearch(mode: Mode, now = new Date()): Promise<ResearchOutcome> {
    const config = researchConfig();
    if (mode === 'scheduled' && (!config.scheduled || !isMorningSlot(now)))
        return { skipped: true, reason: !config.scheduled ? 'not_enabled_for_production' : 'outside_eastern_morning' };
    if (mode === 'preview' && !config.preview) return { skipped: true, reason: 'preview_not_configured' };

    const day = easternClock(now).date;
    const regions = mode === 'preview' ? SEARCH_REGIONS.slice(0, 1) : SEARCH_REGIONS.slice(0, MAX_BATCHES);
    const target = mode === 'preview' ? 5 : DAILY_TARGET;
    const db = getServiceRoleSupabase();
    // Fail before any paid search if the DB schema/owner is missing. Unique
    // claim prevents duplicated cost from a repeated cron call or refresh.
    await assertPaidAllowed(db, config.owner);
    const claim = await db.rpc('levelupos_sales_research_claim', {
        p_user_id: config.owner, p_date: day, p_mode: mode, p_target: target, p_batches: regions.length,
    });
    if (claim.error) throw new Error('Research database claim failed; verify migrations and owner.');
    if (!claim.data) return { skipped: true, reason: 'already_claimed_today' };
    const runId = String(claim.data);
    if (!UUID.test(runId)) throw new Error('Unexpected research run identifier.');

    try {
        const history=await db.from('levelupos_sales_prospects').select('research_evidence,stage,replied_at,won_at,touches').eq('user_id',config.owner).gte('updated_at',new Date(now.getTime()-90*86400000).toISOString()).order('updated_at',{ascending:false}).limit(500);
        const plan=planSearch(day,history.data??[]);
        const settled = await Promise.allSettled(regions.map((region,i) => researchRegion(region, day, config.model,plan[i],
            body=>recordResponse(db,config.owner,'sales',day,runId+':'+i,config.model,body))));
        const usage: ResearchUsage = { search_calls: 0, input_tokens: 0, output_tokens: 0 };
        const vetted: VettedCandidate[] = [];
        let attempts = 0, failed = 0, rejected = 0;
        for (const [index, result] of settled.entries()) {
            if (result.status === 'rejected') {
                failed++;
                const code = result.reason instanceof ResearchProviderError ? result.reason.code : 'provider_network_or_timeout';
                console.warn('[sales-research] batch failed', { batch: index + 1, code });
                continue;
            }
            const batch = result.value;
            usage.search_calls += batch.usage.search_calls;
            usage.input_tokens += batch.usage.input_tokens;
            usage.output_tokens += batch.usage.output_tokens;
            for (const candidate of batch.candidates.slice(0, CANDIDATES_PER_BATCH)) {
                attempts++;
                try { const item=vetCandidate(candidate,batch,now);
                    if(item.evidence.sector!==plan[index]) throw new Error('Wrong sector');
                    vetted.push(item); }
                catch { rejected++; }
            }
        }
        const rows: ResearchRow[] = [];
        for (const candidate of prioritize(vetted)) {
            try { rows.push(toRow(candidate, rows.length + 1)); }
            catch { rejected++; }
        }
        // One transactional write, including the exact result counts. Database
        // constraints preserve previously imported records, opt-outs and edits.
        const finish = await db.rpc('levelupos_sales_research_finish', {
            p_user_id: config.owner, p_run_id: runId, p_rows: rows, p_candidates: attempts,
            p_rejected: rejected, p_batches_failed: failed, p_search_calls: usage.search_calls,
            p_input_tokens: usage.input_tokens, p_output_tokens: usage.output_tokens,
        });
        if (finish.error || !finish.data) throw new Error('Research database finalization failed.');
        const run = finish.data as ResearchRunSummary;
        console.info('[sales-research]', { mode, status: run.status, inserted: run.inserted_count, rejected: run.rejected_count, batchesFailed: failed });
        return { skipped: false, run };
    } catch {
        // No retries of an ambiguous paid run; even if finalization committed
        // before a connection dropped, the status predicate won't overwrite it.
        await db.from(RESEARCH_RUNS_TABLE).update({ status: 'failed', finished_at: new Date().toISOString(),
            error_code: 'database_finalize_failed' }).eq('id', runId).eq('user_id', config.owner).eq('status', 'running');
        throw new Error('Research run could not be finalized. Review the run history.');
    }
}

