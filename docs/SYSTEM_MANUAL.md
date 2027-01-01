# Level Up — living system manual

This is the canonical **source-code** operating manual for Level Up. It complements the owner's visual PDF dated December 30, 2026. It is not a certificate of deployment, successful scheduled runs, or live provider connectivity.

## Architecture

```mermaid
flowchart TD
  M[Owner: mobile or desktop] --> UI[Next.js / Vercel]
  UI --> Chief[Chief of Staff: priorities, voice, calendar]
  Chief --> R[Six research scopes]
  R --> W[App-specific workspaces]
  UI --> D[(Supabase: Auth, Postgres, Storage)]
  R --> D
  W --> D
  J[Vercel cron and connected ChatGPT scheduled research] --> D
  UI --> Q[Workout job queue]
  Q --> A[Manager and Workout runtime]
  A --> V[Optional Railway AgentOS / Postgres]
  Q --> L[Configured local queue]
  D --> I[Inbox, push, progress and usage]
  UI --> P[External integration APIs: Gmail, Plaid, Fitbit, calendar, markets, news]
  G[GitHub source and QA] --> UI
```

Server routes must authenticate the session and use owner-scoped reads/writes. Provider credentials stay server-side. Preview should use isolated fixtures with live integrations disabled. Production changes and external actions remain subject to owner approvals. Agent characters and companion links never create new capabilities or imply an agent is currently running.

## Agent roster and app assignment

| Agent / character | Workspace | Responsibility |
| --- | --- | --- |
| Chief of Staff / Chief | Dashboard, calendar, Chief page | Ranks priorities, deadlines, tasks and agent answers; guided owner-confirmed updates. |
| Sales / Scout | Sales and Business | Vetted law, HVAC and AEC leads, drafts, pipeline, outreach outcomes. Owner must review/authorize sending. |
| Career / Atlas | Career and Resume | Opportunity research, confirmed application stages, follow-ups. |
| Personal Finance / Vault | Finance | Dated reports, categorization/review, budgets and spending insights. No transfers. |
| Grants & Funding / Nova | Funding and Opportunities | Sponsor research, eligibility, fit, deadlines and draft preparation. |
| Government Contracting / Sentinel | Contracts | Market intelligence and notice review; no automatic bidding. |
| Stock & Crypto / Pulse | Markets | Dated report, watchlist, portfolio context. No trades. |
| Workout / Forge | Fitness and command center | Workout plan workflow and recorded job state. |
| Manager / Relay | Command center | Workout brief handoff; separate from Chief. |
| Design & UX / Prism | Dashboard Agents | Heuristic page audits and shared QA/review evidence. |
| Reliability / Shield | Shared QA | Verified browser and test results; does not authorize release. |
| Cost & Usage / Meter | Performance | Usage, estimates, confirmed provider costs, subscriptions and configured alerts. Unpriced/unknown remains distinct. |
| Development / Architect | Development queue (when merged and enabled) | Proposes, implements and validates approved work, then requests exact-SHA merge approval. Worker must remain paused until verified setup. |
| News / Beacon | Newsfeed | News intelligence and feed preferences, not one of the six research inbox scopes. |

The shared character registry is `src/lib/levelupos/agent-characters.ts`. The six research scopes use the existing authenticated agent inbox; other workspaces do not claim agent-chat support. Contextual companions share the existing full-access Chief gate, and use existing page destinations rather than adding another API or provider. Manager and Workout have distinct roles despite sharing a command center.

## App sections

- **Dashboard:** Plan, Agents, Tools; score, habits, to-dos, calendar, notes, Chief and reports.
- **Command center:** Manager/Workout workflow, calendar, Chief, opportunities, funding, contracts, context, inbox, usage and business links.
- **Sales:** Plan, Pipeline, Playbook, Stats, Research. Discover → qualify → draft → owner review → manual outreach → record response → proposal → client/payment. Automatic research capability and external scheduled target are separate; no actual qualified volume is guaranteed.
- **Business:** Overview, Stats, Clients, Projects, Finances, Goals. Cash ledger is separate from personal finance and is not automatic accounting.
- **Personal plan:** To-dos, Habits, Weekly plan, Goals, Trends and score analysis.
- **Tools:** Career, Finance (including transaction review and concierge), Fitness (including workouts and meals), Home search, Markets, News, sports bet tracking.
- **Other routes:** Resume, Emotions, Reflection, settings, auth, upgrade, guest and preview. Access varies by entitlement.

See the [complete page directory](SYSTEM_ROUTES.md) for every page and dynamic subpage. Update [the purpose registry](SYSTEM_PAGE_PURPOSES.json) when page responsibilities change.

## Control flow and boundaries

```mermaid
flowchart LR
  D[Discover or request] --> P[Propose]
  P --> O[Owner review]
  O --> T[Authorized work]
  T --> E[Evidence and results]
  E --> R[Owner decision]
```

For development, use a dedicated branch, required checks, exact deployment SHA, isolated preview, and separate merge approval. Do not equate code presence with a live pass. For sales, save exact draft and verified contact, require owner send confirmation, then record actual touch; reply monitoring is not guaranteed. Finance, funding, contracting and markets produce evidence and draft recommendations, not automatic financial or external commitments.

## Integrations and recurring jobs

- **Vercel cron:** job queue, progress, push, calendar, finance-review notifications, sales research, Plaid sync, fitness sync/reminders, news ingestion, market refresh, Gmail sync, concierge jobs; exact schedules are in [vercel.json](../vercel.json).
- **Supabase:** owner-isolated records, RLS, authenticated APIs and Storage.
- **Railway:** optional Agno manager/workout runtime and separate persistence. Read the deployed configuration before describing runtime choice or charges.
- **Connected research tasks:** schedules, last-run state and output coverage must be verified independently; paused or missing jobs should not be represented as active.
- **Cost controls:** usage estimates, confirmed provider rows and recurring expenses must not be double counted; see the actual Performance page and cost modules.
- **QA:** [shared test contract](LEVELUPOS_AUTOMATED_QA.md). Exact reviewed SHA, valid test scope and verified results are required. Never substitute synthetic CI for live feature evidence.

## Development Agent maintenance procedure

For every approved task, assess whether user-facing pages, agent assignment/responsibility, integration or data flow, schedule, approval boundaries or workflow changed. If yes, update this manual and relevant purpose entries in the **same PR** as implementation. Do not write directly to main.

1. Verify the reviewed source tree and changed files; revise only the relevant sections. Mark candidate or unverified capabilities explicitly.
2. Update `docs/SYSTEM_PAGE_PURPOSES.json` when a page is added, deleted or repurposed. Generate `docs/SYSTEM_ROUTES.md` with `node scripts/sync-system-manual.mjs`.
3. Run `node scripts/sync-system-manual.mjs --check`; the dedicated workflow gates stale route documentation. Check character registry navigation and relevant feature tests.
4. Record manual impact, actual test results and evidence in the private development queue before review; if no impact, say so after inspection. Keep approval and exact-SHA gates intact.
5. After an authorized merge, confirm production deployment before making live claims. For material manual changes refresh the owner's visual PDF after verified deployment, using its exact existing Library identity and a freshly verified current version. If missing access or the revision has changed unexpectedly, report the stale PDF and stop rather than creating a duplicate or overwriting an uncertain revision.

Primary references: [Setup](LEVELUPOS_SETUP.md), [Chief](LEVELUPOS_CHIEF_OF_STAFF.md), [Business](LEVELUPOS_BUSINESS.md), [Calendar](LEVELUPOS_CALENDAR.md), [Sales research](LEVELUPOS_SALES_RESEARCH.md), [Finance](LEVELUPOS_FINANCE_AGENT.md), [Funding](LEVELUPOS_FUNDING_CONTEXT.md), [Contracts](LEVELUPOS_CONTRACTS.md), [Gmail](LEVELUPOS_GMAIL.md), [Career](CAREER_APPLICATION_TRACKER.md).
