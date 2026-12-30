# Sales shared email template

In Sales → Pipeline, open Shared email template, or click Use shared paragraphs in an email draft. Review credibility, offer, meeting request, signature and opt-out. The optional shared meeting request checkbox defaults off so each firm's specific call to action survives. Save any separate personal edits on that draft before previewing the bulk change.

Preview reports all eligible stored prospects (not just loaded pages), shows example before/after bodies and identifies formats needing individual review. Applying requires an unchanged preview token and writes the per-owner template and all safely parsed rows in a single transaction. It leaves subject, destination, personalized prefix, opt-out footer address, other-channel active draft, approved or previously contacted/attempted prospects and their histories unchanged. Unrecognized or oversized drafts stay unchanged. The feature never approves or sends.

The template table uses RLS with authenticated own-read access; only the authenticated server endpoint calls the service-role-only transaction RPC with the verified owner. The bulk transaction locks eligible rows, detects stale version/content/template changes and excludes Gmail delivery reservations, uncertain deliveries and recorded sends. A before-insert trigger applies the template to new prospect email suggestions and email drafts from manual imports and both research feeds. An unrecognized future draft is flagged for manual review; no content is invented or approval granted. Research writers should use the owner's saved shared paragraphs verbatim, retain the personalized greeting, observation, proposed solution and subject, and keep paragraph separators. External writers that already included the stored template pass sharedTemplateApplied=true as the third argument to toRow to avoid inserting the default offer again. The trigger still checks the most recent saved revision.

## Checks

- Run node --test scripts/test-sales-email.mjs scripts/test-sales-domain.mjs scripts/test-sales-research.mjs.
- Run Jest for SharedEmailTemplate.test.tsx, EmailQueue.test.tsx and shared-email/route.test.ts.
- Apply the additive migration to isolated preview. Run scripts/test-shared-sales-email.sql (synthetic transaction rolled back, no provider calls).
- Verify the actual editing controls at 390x844 and 1440x900 with synthetic data. Verify Vercel build, CI and deployment. Do not use real mail integrations for testing.
