# Level Up automated QA

This runner is the shared test entry point for Development, Design & UX and Reliability agents. It does not use ChatGPT's cloud browser, change login security, call an LLM, send emails, approve changes, merge PRs or deploy production. It is additive; existing app workflows and agent scripts remain unchanged.

## What runs

- Every PR and main push: safety checks and a real Chromium test against an isolated synthetic HTTP app. No real secrets or accounts. The fixture covers all 16 current sidebar destinations at 390x844 and 1440x900 plus login (34 checks total) and tests that attempted mutations are intercepted.
- Manually dispatched from main only: authenticated preview navigation and render/overflow checks, using an operator-configured stable origin and dedicated preview identity. The expanded suite includes 26 distinct routes (all 16 sidebar destinations plus all 15 Design & UX screens, deduplicated), login, 54 responsive navigation checks and 30 design audits. Test scope is page smoke/UX evidence, not exhaustive functionality or subjective visual review.
- Manually dispatched from main only: anonymous production /login smoke on both viewports, without credentials or private screenshots. Production authentication tests require a future server-enforced read-only synthetic account. Do not substitute the owner's account.

## One-time activation (owner)

1. In Vercel, use an existing stable branch alias for a trusted staging branch or configure a stable preview domain. Verify that domain targets the intended preview deployment and never production. Use a separate real Supabase project for preview; do not reuse the production project. Vercel preview environment values must point to the preview project and have external integrations and cron/worker side effects disabled. Do not put production provider credentials in preview.
2. In the preview Supabase project, create a dedicated confirmed email/password test user using the secure dashboard. Seed synthetic records only, grant the app access required to see its 16 pages, and ensure no real Gmail, Plaid, payment, notification or AI provider accounts are connected. Record the exact auth user ID. Do not paste the password in chat or commit credentials.
3. In Vercel project Settings -> Deployment Protection, create a named Protection Bypass for Automation secret if preview is protected. Do not disable Deployment Protection. Store the revocable value in the GitHub environment secret below. The runner requests a bypass cookie using the official headers against the exact configured preview origin, never a URL containing a secret. Vercel's secret can apply project-wide, so restrict access and rotate it if exposed.
4. In GitHub repository Settings -> Environments, create `qa-preview` with deployment branches restricted to main and required reviewer if available. Add the variables and encrypted environment secrets listed below. Create `qa-production`, also restricted to main, with only the production origin variable. Never use repository-wide secrets for these credentials. Only dispatch against preview builds whose code you have reviewed; application JavaScript can see its own test credentials. The repository is public: artifacts must never include real app data, screenshots, traces, storage state or raw error bodies.
5. After merge, Actions -> Level Up QA -> Run workflow -> main -> preview and enter the exact reviewed Vercel deployment commit SHA. Review the 54 checks and 30 audited views and the sanitized summary artifact. Run production-public separately. Until both run successfully, report live QA as not verified. Repeat for each approved preview build, checking the Vercel status separately; the runner also verifies a public SHA-only endpoint before and after each viewport. A branch alias may move asynchronously. CI fixture passing is not a live deployment pass.

| qa-preview variables | Purpose |
|---|---|
| QA_PREVIEW_ORIGIN | Exact HTTPS preview origin, no path/query |
| QA_PRODUCTION_ORIGIN | Exact HTTPS production origin (deny comparison) |
| QA_PREVIEW_SUPABASE_ORIGIN | Exact preview Supabase API origin |
| QA_PRODUCTION_SUPABASE_ORIGIN | Exact production Supabase API origin (deny comparison) |
| QA_SYNTHETIC_DATA | true only after verifying isolation and fixture-only data |

| qa-preview secrets | Purpose |
|---|---|
| QA_TEST_EMAIL | Dedicated preview account |
| QA_TEST_PASSWORD | Unique preview test password |
| QA_TEST_USER_ID | Expected preview auth UUID; validated after normal login |
| QA_VERCEL_SECRET | Optional Vercel automation protection secret |

qa-production requires only QA_PRODUCTION_ORIGIN. No test credentials, Vercel bypass secret or screenshot setting.

## Agent handoff

Development Agent: verify the GitHub PR's exact head SHA and all required checks. Dispatch live preview from trusted main against the reviewed Vercel deployment with expected_sha matching that SHA. Retrieve schema 2 summary from that successful workflow run (not an arbitrary uploaded file or a user-entered count). Require mode=preview, deploymentSha matching the reviewed PR head, complete=true, expectedChecks=54, passed=54, failed=0, design.expectedViews=30 and design.auditedViews=30. Also require actual feature tests and database checks where applicable. Record run URL, tested SHA and scope in validation_summary. Missing, stale or mismatched evidence is a blocker, never a pass. Inspect the same evidence again before merging exact approved head. Do not grant the worker or CI approval authority.

Design & UX Agent: the CI browser invokes the same inspect() implementation used by the app for all 15 registered screens on mobile and desktop. The sanitized artifact contains only route, viewport, screen depth, fixed rule codes and severity; no page text, account data or screenshots. Review failed routes first, then repeated High/Medium heuristic flags and propose one deduplicated fix with measurable acceptance criteria. Heuristic flags are review evidence, not automatically proven defects. The in-app panel links to QA reports. For screenshots, run the same runner in a private trusted workspace using only synthetic preview data with QA_SCREENSHOTS=true and an output directory outside git. Do not upload screenshots to public GitHub Actions. Review actual imagery for spacing, scroll behavior and usability; overflow alone is not a design audit.

Reliability Agent: use the same summary to identify failing routes and authentication issues. Production-public validates only the login surface. No API mutations, real sales messages, scheduled jobs, subscriptions, or agent model calls are part of this QA suite.

## Local use

Install Playwright 1.62.1 separately (not in the app dependency tree), install Chromium via its CLI, set PLAYWRIGHT_MODULE to the package path if needed, and run:

    node --test qa/safety.test.cjs
    node --test qa/fixture.test.cjs
    node qa/browser.cjs

The last command needs the environment values above plus QA_MODE=preview or production-public. Local output defaults to qa-results; set QA_OUTPUT to a private temporary directory. The runner creates fresh contexts for each viewport and never persists cookies or authentication state. It reports blocked requests and fails on failed/skipped checks. Browser network restrictions are defense in depth, not a server-side read-only permission mechanism: preview DB/project isolation and disconnected integrations are mandatory.

## Limits

No automatic merge or live secret-bearing run from PRs, because this repo is public. No arbitrary URL workflow inputs. Expected SHA is a validated 40-character commit ID, not a URL or executable expression. A live run from main needs a candidate deployed to the trusted isolated preview alias with the SHA endpoint. Do not relax secret environment branch restrictions to run a candidate. Live preview dispatch must use main workflow and a trusted deployed build; production is anonymous until a genuinely server-enforced restricted account is built. Browser smoke does not test every button or workflow; use the existing fixture/domain tests for those and add targeted synthetic scenarios over time. GitHub Actions may consume runner minutes; this workflow adds no paid AI service.


### Development Agent synthetic form checks (opt-in)

Only against the dedicated synthetic preview database and reviewed candidate, with worker paused and synthetic fixtures pre-seeded, dispatch preview with `test_development` enabled. The default scan remains strictly read-only. The opt-in only arms one POST at a time on the exact Development Agent route, after verifying the configured identity and deployment SHA. Test request, build approval, missing-evidence merge refusal, valid synthetic review approval, and decline on mobile and desktop. Never use this on production, a live account, or a preview with real integrations. Seed synthetic titles `QA synthetic workflow mobile proposed`, `QA synthetic workflow mobile missing-evidence`, `QA synthetic workflow mobile tested` and matching desktop titles. The worker must remain paused; test approvals are data-only, not authorization to merge an actual PR. Verify persisted synthetic rows in the preview DB, then remove only the identified synthetic fixtures. Record the 12 feature checks separately from 54 navigation checks and 30 design views.


### App-wide UX and Chief feature checks
The trusted `full-ux-preview` target keeps exact authenticated static-route navigation coverage, but the source-proven `/habit/today` redirect is explicitly verified against `/habit` and only the canonical page is visually audited. The `full-ux-chief-preview` target additionally checks the two-card landing, All agents navigation and the fixed agent links plus schedule states in both viewports. Use it only after verifying the exact isolated deployment and adding the synthetic owner's non-production schedule fixture; the read-only route guard remains in effect. No passwords, record identifiers or page contents are retained in reports. Never infer full dynamic or alternate-route coverage from this report.

### Agent Command Center checks
The trusted `command-center-preview` target is read-only and isolated-preview only. It verifies unauthenticated redirects for Command Center query tabs and the old standalone Development, Inbox and Sales routes, guest isolation, then authenticated mobile 390x844 and desktop 1440x900 tab navigation, active labels, keyboard focus, overflow, direct tab links, unknown-tab fallback, back/forward, Work pane return, Inbox thread return, Sales Email/LinkedIn queue switching, and the old standalone routes. Mobile Inbox return uses the visible Back to inbox control; desktop Inbox return uses the still-visible conversation list and Inbox tab because the Back control is intentionally hidden above 760px. Sales queue switching uses the mobile Outreach queues control or the desktop Sales workspace control, matching the existing Sales Command Center layout. Limited-tier and second-owner isolation still need a separately provisioned synthetic account. Dispatch from main only, with the exact reviewed SHA. Reports keep fixed check names and never include page text, credentials or record IDs.


### Sales inventory count checks (opt-in)
For `command-center-preview` only, after verifying the exact isolated deployment, dedicated synthetic owner, disconnected integrations and exclusive QA reservation, select `sales_inventory=zero` or `sales_inventory=full`. The operator must independently verify the dedicated owner's SQL counts are respectively 0/0 or 100/100 unique unused destinations and seed only clearly synthetic non-contactable fixtures as needed. Run both modes separately, verify exact SHA, 54/54 navigation, 30/30 design, 28/28 Command Center checks and `salesInventory.expectedChecks=4`, `passed=4` with both channels and both viewports. The check reads visible counters after selecting the respective queue, publishes only fixed check names and expected synthetic count, and does not seed, approve, send, or delete data. After full-mode testing remove exactly the isolated fixture rows and verify baseline and zero residue. Default `off` preserves existing QA; never enable this mode on production or use real account data. A synthetic fixture assertion is not authenticated live QA evidence.
