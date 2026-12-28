# Business Command Center

Open /levelupos/business from the dashboard. Sales & proposals links to the existing /levelupos/sales pipeline (including the service packages, discovery, deal planning, exact proposal snapshot and manual sending workflow from PR #22). Existing prospects, approvals, notes and opt-outs are not overwritten.

## Workflow

- Overview: actual month-to-date cash received/paid and net cash before taxes; current active client monthly fees; recorded outreach touches, replies, discoveries and wins; due follow-ups; delivery/renewal work and active goal progress.
- Sales: review the daily research queue, save and approve the exact outreach draft, send manually, record actual touch and stage; complete discovery and approve proposal before copying. The proposal is an estimate, not a signed contract or cash collected.
- Clients: track contact, relationship status, agreed monthly fee, renewal/follow-up and notes. Create a client from a won prospect; verify its actual agreement before saving. Projects link to a client; milestones link to a project. Mark completion or blockers and progress.
- Finances: manually enter actual receipts and payments in USD with dates; correct or void entries. This is a separate cash ledger, not bank synchronization, invoicing, accounting, tax filing, or transfers. Net cash is not accrual profit. Current active agreed monthly fees are not historical MRR or cash receipts.
- Goals: create bounded daily, weekly or monthly goal periods. Contacts count actual recorded touches (including follow-ups); other funnel metrics count actual stage timestamps. Revenue and net cash use the dated cash ledger; MRR uses today's active-client fees, not historical fees.
- Chief's daily briefing includes dated project and milestone deadlines, client renewals, blocked delivery and upcoming goal review. Existing calendar voice controls are unchanged; calendar events are not automatically created by business edits.

## Voice / text

Use the global voice button, or Talk to Chief and Start conversation. Existing browser speech recognition, deterministic intent parsing, guided responses, durable memory when enabled; no added model or paid API. Each business write is drafted, read back and requires explicit confirmation. Say "save it", "go ahead and save it" or tap Save business update. Say "discard draft" to cancel; unrelated conversation never replaces the draft. Ambiguous/missing record names require an exact name. No sending messages, bank transfers, provider writes or other external side effects.

Examples:
- "Add a new client named Example Firm"
- "Change client Example Firm monthly fee to $500"
- "Update client Example Firm: contact info@example.invalid"
- "Add project Intake for client Example Firm due Friday"
- "Add milestone QA for project Intake due tomorrow"
- "Update project Intake: progress 75"
- "Mark project Intake as complete"
- "I received $1250.55 from Example Firm today"
- "I spent $45.25 on software yesterday"
- "Set daily contacts goal to 20"
- "Set monthly revenue goal to $10000"
- "Mark prospect Example Firm as replied" / "I contacted Example Firm" (contact requires the saved approved outreach)
- "Update prospect Example Firm: notes Follow up with managing partner"
- "Update outreach for Example Firm: message [actual draft]" / "Approve outreach for Example Firm"
- "Update proposal for Example Firm: setup $5000" / "Approve proposal for Example Firm"
- "Create client from won prospect Example Firm"
- "Show my business progress"

Use forms for complex records, bulk imports and unsupported speech phrasing. The business overview currently reads up to 1,000 newest records of each source, labels partial coverage, and does not fabricate actual outcomes from aggregate or vague statements. Voice speech recognition is browser-dependent and is not speaker identification. No new paid API calls or scheduler changes; existing optional billable sales research remains unchanged and must not be activated for this release.

## Database and verification

The sales playbook migration adds nullable deal_plan to the existing owner-scoped CRM. Business migration adds owner-only records for five types, integer cents, same-owner parent references and status/amount checks; no delete grant (archive/void instead). The memory context bound is increased from 1 KB to 20 KB for confirmed drafts; no history deleted. Existing authenticated RLS and optimistic version checks retained; new direct mutations check owner, type and version. Repeated identical business record saves use request IDs. On stale CRM writes, refresh before retrying.

Migrations applied through Supabase management tools; preview's generated versions are 20261228041309 (playbook), 20261228082729 (business), production versions match repository filenames 20261228083205 and 20261228083220. Verify by migration name and schema rather than replaying the preview versions. Rollback-only fixture script scripts/test-business-db.sql checks five record types, ownership/anon isolation, invalid amounts and stale version. Use only synthetic fixtures. No personal/client details stored in GitHub.

Regression: node --test scripts/test-business.mjs scripts/test-sales-domain.mjs scripts/test-chief-conversation.mjs scripts/test-chief.mjs (44 passed); changed-scope strict TypeScript; isolated local Next API/browser fixture at 390×844 and 1440×900. Mobile hands-free five record types, sales approve/contact/reply, draft cancellation, accurate cash/MRR, Chief deadlines and no microphone/speaker overlap; desktop manual save, resumed draft, proposal save/approve snapshot. Physical microphone and bank data were not tested. Preview and prod migration fixture checks passed.
