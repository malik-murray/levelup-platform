# Automated daily sales research: LevelUpOS

This is the scheduled research-to-CRM continuation of PR #14. It uses the app's existing Vercel Cron, server-only OpenAI API key, and Supabase. No file upload or separate runner is required after activation. The legacy ChatGPT research report and manual import remain fallbacks until the automatic system is verified. Keep the old automation active until successful production runs are confirmed, then decide whether to pause it or retain it as a backup.

## What happens every morning

- Vercel calls /api/cron/sales-research at 12:00, 13:00 and 14:00 UTC. The handler checks 8 AM or 9 AM America/New_York (8 AM primary, 9 AM catch-up if no run was claimed; daylight-saving aware) and only runs in the configured production environment. One durable claim per owner and Eastern date blocks duplicate paid runs.
- Five independent regional agent calls use the OpenAI Responses API with live web search and strict JSON output. They seek up to eight candidates each, beginning with the DMV, other East Coast markets, and nationwide fallback. Each candidate must pass application-route, source, buyer/contact, small-firm and workflow evidence gates. The direct job posting must be independently backed by the provider's completed open-page/find-in-page metadata; other evidence URLs must match retrieved or cited source metadata. AI interpretation of evidence is not a guarantee the job is still open or that the firm will buy.
- The fit rubric is calculated by code: +3 relevant active hiring; +2 sourced workflow; +2 verified 5–20 employee count (not attorney count); +2 evidenced direct buyer route; +1 verified software. High fit (8–10) precedes other qualified candidates, then geography and score. Firms require 2–30 officially listed attorneys or employees, verified consumer practice and actionable public professional contact route. No private CRM records are sent to the web model.
- Up to 20 new firms enter the existing private CRM in one transaction, with stable ID from website domain, normalized firm name, evidence and contact-specific drafts. Domain, stable ID and normalized name collisions skip inserts and never overwrite saved notes, prior approvals, or opt-outs. Different aliases/domains in historical manual reports may still need reconciliation. No real lead data is written to GitHub. There is no sending, form submission, or automatic approval.
- If there are fewer than 20 genuinely qualified **new** firms, show the actual number. Fail/partial results are visible, not silently replaced with fictional data. The daily run panel shows current status, counts, seven days of history and completed-response token/tool usage. Today’s AI leads is an explicit view.
- If a run times out before finalization it may remain running; the UI flags interrupted/long-running attempts after 10 minutes. No automatic same-day paid retries; next day's scheduled job gets a new claim. Vercel cron delivery is best effort.

## One-time preview setup (do not point test at production)

1. Use a separate preview Supabase project or an explicitly approved development branch. Verify its project reference/hostname independently; Vercel's Preview variables must point to it, not production. Creating a separate project/branch may have a cost. If you do not have an isolated preview database, stop and choose one before testing.
2. Apply migrations 100_levelupos_sales.sql, 101_levelupos_sales_research.sql 102_levelupos_sales_least_privilege.sql and 103_levelupos_sales_external_research.sql in order, checking migration history first. If 100 was already applied, do not replay it. The new table has owner RLS and service-role-only claim/finalize RPCs. Browser roles cannot forge run history, research evidence or deduplication keys. Run scripts/test-sales-research-db.sql **only on the isolated preview** for non-billable fixture checks; it rolls back its own records. Review Supabase advisors and migration history.
3. Create/sign in as the intended test user in that project. Get that user's UUID from Supabase Auth; do not use an email guess or another account. Set the Vercel Preview variables for this branch only:
   - Existing NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY — from the same isolated project, with the service key server-only.
   - Existing OPENAI_API_KEY and CRON_SECRET — server-side only. Use an API key with web-search-enabled model access and appropriate billing controls, not ChatGPT subscription credentials.
   - LEVELUPOS_SALES_RESEARCH_ENABLED=true
   - LEVELUPOS_SALES_RESEARCH_OWNER_ID=the test user's UUID
   - LEVELUPOS_SALES_RESEARCH_PREVIEW_DB_HOST=the exact isolated Supabase URL hostname (no scheme/path; never the production host)
   - Optional LEVELUPOS_SALES_RESEARCH_MODEL (default gpt-6.2-sol; choose a compatible Responses model with web search, reasoning open-page actions and strict JSON). Never commit a real credential or owner identifier.
4. Redeploy the preview. Sign in to /levelupos/sales and verify the panel reports Preview test mode and the proper DB is configured. As the configured owner, click Run one preview research test, review the cost confirmation, and wait several minutes. This runs one DMV agent batch, target five qualified records (instead of five concurrent batches, target 20). Verify the run counts, sources, saved drafts and that no messages were sent; test reload, an already-claimed day, and second-user isolation. A valid run can return fewer than five or none; review source metadata and provider limits before adjusting. The preview endpoint can't run against Production or accept a client-chosen user, prompt or model.
5. Vercel Cron runs only on the production deployment. To enable the 8 AM schedule, **after preview verification and explicit owner approval**, merge PR #13, PR #14 and this stacked PR in order, carefully apply the missing migrations to production, then configure the corresponding production variables (correct production user UUID, ENABLED=true; never set the preview flag on production). Redeploy and check the first scheduled result and CRM. A disabled/unconfigured environment does not perform paid research.

## Usage controls and provider

Production: at most one claimed run each Eastern day, five regional requests in parallel, each up to 20 web tool calls and 7,000 output tokens; 220-second request deadline and 300-second Vercel route maximum. Preview: one batch/day. No provider retries. A timed-out API request can still incur provider charges; observed usage is from completed responses and not a hard dollar cap. Input and search token usage vary. Set provider budget alerts/project limits before enabling. Existing cron jobs are preserved.

Official references:
- https://developers.openai.com/api/docs/guides/tools-web-search
- https://developers.openai.com/api/docs/guides/structured-outputs
- https://developers.openai.com/api/docs/models/gpt-6.2-sol
- https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs

## Testing

Node 22.18+ dependency-free tests: node --test scripts/test-sales-domain.mjs scripts/test-sales-research.mjs.
Run the normal repository Next.js type check, lint and build with installed dependencies. The mocked provider tests do not call OpenAI or exercise live Supabase. The isolated SQL test uses fictional fixture users and a rolled-back transaction; it is not a live production migration. Independently confirm actual provider output contains open-page actions and returned source metadata; fail closed if it doesn't.

Not in this change: automatic email/LinkedIn outreach, response sync, calendar, proposals, or guaranteed 20 results/day. The AI gathers and vets; Malik reviews and approves before any contact.

## ChatGPT task ingestion fallback
The existing authorized daily ChatGPT task may use the same service-role-only claim and finish RPCs with `p_mode='external'`, a verified owner UUID, and the same date and deduplication controls. Its public source evidence is independently opened and verified by the task; API token/tool metrics are not captured by this integration. Keep the Vercel native scheduler disabled until its provider test passes, and use only one primary research engine. No sends or automatic approvals. No app keys are shared with the task: it uses the user's authorized Supabase connector. A scheduled task can fail if connector access is lost; verify each run and report rather than claim successful ingestion.


### Outcome-first outreach

Every new qualified prospect receives a distinct email draft, even when another contact channel is preferred. The subject highlights a relevant business outcome; the opening names a verified hiring trigger and responsibility; the body frames reduced repetitive work and a plausible company-specific financial benefit, uses truthful historical founder proof, and asks for a 15-minute conversation. Industry examples guide the angle but never replace prospect evidence. Gains are possibilities rather than guaranteed savings. Existing approvals, drafts, contact verification, deduplication and the disabled-by-default native research schedule are unchanged.

## External opportunity research (v2)

The subscription-backed external task can validate with `vetOpportunityCandidate` and rank with `prioritizeOpportunities`. It still uses the existing owner-scoped research claim and finish RPCs, no extra API calls, no changes to paid/native research, and no automatic contact. A verified current hiring signal is one possible discovery path. Official, independently opened evidence of manual work, response delays, expansion, owner workload, or growth can qualify without an open job if a concrete recurring workflow in the target industry is independently supported. Third-party reviews and directories can help find firms but cannot by themselves establish their operational facts.

The external validator accepts the ordinary candidate shape with `job: null` when there is no hiring signal (otherwise fully verify the job). Add:

- `opportunity.discovery`: actual retrieved discovery source URL and category (employer_careers, ats, directory, trade_association, company_news, owner_interview, public_review, official_workflow, other). Used to compare actual qualification and contacted-cohort outcomes by source.
- `opportunity.signals`: one to six entries with `kind` from `hiring, manual_workflow, response_delay, expansion, owner_workload, growth`, exact opened HTTPS `url`, paraphrased `detail`, and actual `observed_date` (YYYY-MM-DD or empty only for hiring or a persistent manual workflow). Hiring must match the active verified job; all other signals must be firm-published. No duplicated signal kinds or URLs. Dated signals must be within 90 days (jobs within 60).
- `opportunity.workflow`: exact opened official source or verified hiring page, and specific recurring duty `detail`.
- `opportunity.impact`: opened official or hiring source `url`, observed `detail`, conditional financial `mechanism`, and exact paraphrased numeric `metric` present in the sourced detail or empty. Never invent a number.
- All usual team, contact, software, hypothesis, blocker and sales fields. Official team roster and published business email pages must be opened, and recruiting/restricted addresses are excluded. Direct buyer status requires an explicitly sourced decision-maker mailbox. No email verification probes. Unconfirmed tools earn no feasibility point.

The deterministic 10-point rubric is pain (3 for documented manual work, response delay or owner workload; 2 for a concrete workflow with other signals), impact (2 with a sourced quantitative operational metric, 1 for a plausible qualitative financial mechanism), urgency (1 for a verified date in the last 30 days, 1 for multiple distinct signals and sources), ideal verified employee size (1), direct contact (1), and verified software feasibility (1). Require at least 5, with 8+ high priority. This is an evidence-based fit measure, not confirmed sales intent or a calibrated probability. Outreach outcomes are tracked separately. Historical v1 scores remain labeled, without rescoring or changing existing drafts.

The existing research evidence JSON keeps the `job` field as a backward-compatible primary evidence reference; for non-hiring records its title is the actual signal category and application is empty. Version, links, financial mechanism and score breakdown live in `research_evidence.opportunity`. Use the version-aware `toRow` conversion; never synthesize an application or job. No database migration is required. External count caps remain 1,000 actually screened and 100 inserted, with up to 120 qualifying rows to account for deduplication. Additional discovery results can be tracked separately from actual screens.

Run `node --test scripts/test-sales-research.mjs scripts/test-sales-domain.mjs` and `npx jest src/lib/levelupos/sales-discovery.test.ts` using synthetic fixtures, then typecheck and build. Enable v2 in the external task only once main and the production UI have been verified. Keep owner verification, source checks, deduplication and manual review unchanged.

## External high-volume discovery

The native paid runner stays capped and disabled unless separately authorized. The subscription-backed worker should use `planDiscoveryBatches` / `discoveryPlanFor` to search Law, HVAC and AEC across multiple markets and source types in one run: employer career pages, ATS listings, trade directories, association directories, official workflow pages and company news. Directories and reviews may discover firms; they cannot by themselves prove workflow, size or contact facts.

Screen 300–500 businesses when public sources support that volume, qualify only records that pass `vetOpportunityCandidate`, and keep the deployed v2 rubric unchanged. Track discovered, screened, qualified, duplicate, rejected and inserted counts separately with `measureDiscoveryYield`, including yield by industry, source and signal. Skip guessed emails, recruiting addresses and unsuitable company contacts before insertion. Do not invent evidence or lower gates to hit numerical targets. No outreach.

Run Law, HVAC and AEC discovery in parallel with `assignParallelDiscoveryWorkers`. Each industry worker is read-only: it may search and open public pages, and it must not write prospects, refill ledgers, approvals or owner data. After the independent results return, `qualifyDiscoveryResults` applies the existing `vetOpportunityCandidate` gate, rejects wrong-industry or unverified records, ranks with `prioritizeOpportunities`, and deduplicates by official domain and public email. `planCentralIngest` then prepares one serialized `levelupos_sales_refill` payload. Discovery workers never call that RPC.

The daily objective is 60–100 genuinely qualified prospects, not more searches. Current throughput is limited by verified yield and by serialized research, not by the V2 score threshold. Keep owner isolation, the existing refill advisory lock, and Work Registry resource leases. Do not raise native paid-research caps, send outreach, or lower qualification gates to chase volume. Existing refill limits remain in force until a separately approved migration.
