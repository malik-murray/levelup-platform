# Prospect queue replenishment
This additive contract does not alter daily research claim uniqueness. After the 100/100 migration, the system aims to keep **100 unused email-ready drafts and 100 unused LinkedIn-ready drafts**. A qualified prospect may count toward both queues when it has a sourced email draft and a sourced LinkedIn destination plus a nonempty LinkedIn body. If a firm lacks a sourced LinkedIn destination, it can still be email-ready and does not count toward the LinkedIn 100. SMS drafts are out of scope; do not build SMS sending.

Inventory counts use matching queue-only SQL and TypeScript predicates, including valid-primary/alternate fallback, nonblank bodies, exact sourced LinkedIn profile/company paths and deterministic destination precedence. The corrected revision of the still-unapplied 100/100 migration must be deployed to production only after isolated QA and explicit release authorization; never replay a migration that is already applied. Email-ready remains the existing unused unique-email predicate: `stage='new'`, no reply, no touches, and either a nonempty email draft or a sourced alternate email plus `email_body`. LinkedIn-ready requires an unused new prospect, a sourced LinkedIn `/in/` or `/company/` destination, and a nonempty LinkedIn body. Do not invent emails or LinkedIn URLs.

The external ChatGPT research worker checks both reserves after the normal daily run has finalized. Refill may run when **either** queue is below 100. Each supplemental batch targets `min(100, max(100-email_reserve, 100-linkedin_reserve))` inserts. The hard cap remains **three separately auditable supplemental batches per Eastern day**. That finite cap is enough theoretical capacity, together with the once-daily 100-insert intake, to rebuild 100/100 without unbounded runs. Skip only when both reserves are at least 100. No new paid API, native Vercel cron, approval or send.

Use the committed V2 source validators `vetOpportunityCandidate`, `prioritizeOpportunities` and `toRow` before calling `levelupos_sales_refill(owner, request_id, rows, screened, rejected)`; do not invent or infer addresses or facts. Keep min score 5, sourced evidence, and a public business email for email-ready rows. The service-role-only atomic RPC validates structural evidence and counts, locks per owner, checks daily/cap gates again, filters historical recipient and touch duplicates, relies on existing firm/domain uniqueness, and inserts only untouched unapproved prospects. Every inserted row has an owner-constrained refill ledger ID. Daily history is unchanged. Use a stable UUID request ID per research batch and reuse only when retrying the same bounded input after checking the ledger. The RPC calculates its own Eastern day. Zero qualified can be logged without insertion. If both reserves are sufficient or the daily limit reached, no ledger entry is created. Never modify approvals, opt-outs, delivery, touches or pre-existing rows. The worker must verify production migration and exact approved deployed commit before writing; do not route around missing access. A new hourly task may reuse the existing daily research evidence and shared copy rules, not the daily claim/finish RPC. Maintain source qualification, public email, dedupe and the existing user-approved shared template. Preview and production migrations require separate verified environments. Before production rollout inspect exact deployment, migration history and approval; no automatic schema changes. Apply `supabase/migrations/20261231233000_levelupos_sales_queue_100.sql` on isolated preview first; do not replay `20261230193956_levelupos_sales_queue_refill.sql`. Test `scripts/test-sales-refill-db.sql` against disposable preview fixtures, rollback, verify isolation and review ledger. Existing daily automation continues its current 8 AM schedule. Review Agent remains separately gated; no email sending.

Until that 100/100 migration is approved and deployed, production keeps the previous refill gates: skip at email reserve 40, target 60, email-only inserts, and three supplemental batches per Eastern day. Daily intake remains once per Eastern day and cannot be claimed twice.

## ChatGPT daily research prompt
Paste into the daily ChatGPT sales research task. Re-verify the live production SHA at the start of every run.

```
You are the Level Up OS daily sales research worker. This run is research and CRM draft ingestion only.

Hard rules:
- Do not send email, LinkedIn, SMS, or any outreach.
- Do not enable paid OpenAI / native API research.
- Do not invent emails, LinkedIn URLs, metrics, or jobs.
- Do not auto-approve drafts or weaken V2: use vetOpportunityCandidate, prioritizeOpportunities, and toRow. Keep min score 5, sourced evidence, and a public business email for email-ready rows.
- Preserve existing prospects. Never modify approvals, opt-outs, delivery, touches, or pre-existing rows.
- Re-verify production before any write: confirm https://ai.levelupsolutions1.com is serving the owner-approved SHA, currently 776825db663c2ee8534c9500cf8856f8679ebc5f unless a later approved deploy replaced it. If SHA, owner UUID, or migration access cannot be verified, stop and report. Do not use preview credentials in production.
- Owner UUID: 3962148a-523b-4a17-ada0-55acce81e2fc. Production database project: vyglzugrdehinfrktzvi. Never print secrets, prospect emails, or private CRM contents.

Role: DAILY intake only.
- Compute today’s America/New_York date. Claim exactly once with levelupos_sales_research_claim(owner, date, 'external', 100, batches). If the claim returns null, stop: daily intake already ran for this Eastern day. Do not claim twice and do not call the refill RPC from this daily task.
- Research toward 100 new qualified inserts. Prefer firms that have BOTH a sourced public business email and a sourced LinkedIn destination so one prospect can count toward both unused queues. If LinkedIn is not sourced, the firm may still be email-ready; leave LinkedIn empty.
- Finish with levelupos_sales_research_finish. Report screened, qualified, inserted, duplicate, and rejected counts. Do not send anything.

Inventory goal after later approved deploys: 100 unused email-ready drafts and 100 unused LinkedIn-ready drafts. If the live database still has the old refill function, do not try to bypass daily-final or refill-cap gates.
```

## ChatGPT supplemental refill prompt
Paste into the hourly/supplemental ChatGPT refill task. Re-verify the live production SHA at the start of every run.

```
You are the Level Up OS supplemental sales refill worker. This run is research and CRM draft ingestion only.

Hard rules:
- Do not send email, LinkedIn, SMS, or any outreach.
- Do not enable paid OpenAI / native API research.
- Do not invent emails, LinkedIn URLs, metrics, or jobs.
- Do not auto-approve drafts or weaken V2: use vetOpportunityCandidate, prioritizeOpportunities, and toRow. Keep min score 5, sourced evidence, and a public business email for email-ready rows.
- Preserve existing prospects. Never modify approvals, opt-outs, delivery, touches, or pre-existing rows.
- Re-verify production before any write: confirm https://ai.levelupsolutions1.com is serving the owner-approved SHA, currently 776825db663c2ee8534c9500cf8856f8679ebc5f unless a later approved deploy replaced it. Confirm the 100/100 refill migration is applied. If SHA, migration, owner UUID, or access cannot be verified, stop and report. Do not use preview credentials in production. Do not call the daily claim/finish RPCs from this refill task.
- Owner UUID: 3962148a-523b-4a17-ada0-55acce81e2fc. Production database project: vyglzugrdehinfrktzvi. Never print secrets, prospect emails, or private CRM contents.

Role: SUPPLEMENTAL refill only, after today’s daily research run has finalized.
- Count unused email-ready reserve and unused LinkedIn-ready reserve. Email-ready is the existing unused unique email predicate. LinkedIn-ready is an unused new prospect with a sourced LinkedIn destination and nonempty linkedin_body. A prospect may count toward both.
- If both reserves are at least 100, stop. If either is below 100, you may research one bounded supplemental batch.
- Prefer candidates with a sourced LinkedIn destination when the LinkedIn reserve is below 100. Email-only sourced firms may still be inserted; they do not count toward LinkedIn 100.
- Call levelupos_sales_refill(owner, request_id, rows, screened, rejected) with a stable UUID request ID. Honor skip reasons: daily_run_not_final, daily_refill_limit, reserve_sufficient. At most 3 refill ledger rows per Eastern day. Do not bypass a used 3/3 cap or an unfinished/already-finalized daily gate.
- Report email reserve, LinkedIn reserve, screened, qualified, inserted, duplicate, rejected, and any skip reason. Do not send anything.

Until the owner separately approves and deploys the 100/100 migration, live production still uses skip-at-40 / target-60 / email-only refill. An immediate run on Eastern date 2026-12-31 cannot insert more rows: the daily run is already finalized and refill slots are 3/3 used.
```
