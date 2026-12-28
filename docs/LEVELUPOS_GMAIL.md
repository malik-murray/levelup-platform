# Native Business Gmail
The Sales workspace within Business Command Center has an owner-only Gmail connection, sends the exact saved and approved outreach draft only after a second confirmation, and records the Gmail receipt using a service-only reservation/finalization transaction. Native OAuth is deliberately off until configured. No LLM, paid email vendor, or new paid API tier is used. The raw Gmail API is used on Google's Standard Tier; keep the Cloud project unenrolled from Scaled Tier. The 20-attempt rolling 24-hour cap is below normal Gmail limits and does not replace mailbox/provider limits. Hourly reply monitoring is bounded to four prospect candidates per invocation and five tracked deliveries per prospect; manual refresh is also available. No automatic sending or bulk sending. No message bodies are persisted beyond existing approved CRM drafts/touches. Plain-text portions of tracked threads are only presented live; HTML-only messages and attachments are not rendered. The conservative reply heuristic cannot guarantee every automatic message is correctly classified; review ambiguous and nuanced opt-outs manually.

## Configuration (preview first)
Enable Gmail API in a Google Cloud project controlled by the business. Prefer an Internal Google Workspace OAuth consent screen, if the business mailbox belongs to that Workspace organization. The Gmail send scope is sensitive and Gmail readonly is restricted. If using an external/testing project, verify Google policy; refresh tokens for external testing apps may expire after 7 days, and external production use of restricted scopes may require verification/security assessment. No new paid service is authorized. Create a Web application OAuth client. Add the exact callback URL for each environment (different clients/keys preferable):
- Production: `https://ai.levelupsolutions1.com/api/integrations/google/callback` (also supports the original `/api/levelupos/gmail/callback` path). Choose exactly one registered path per environment.
- Preview: the exact stable isolated preview origin plus `/api/integrations/google/callback` (or the original path above).
- Local: `http://localhost:3000/api/levelupos/gmail/callback`.

Set these **server-only** Vercel variables via the dashboard secret UI, never GitHub, chat or browser JS:
- LEVELUPOS_GMAIL_OWNER_ID: verified LevelUpOS account UUID (not Google identity)
- LEVELUPOS_GMAIL_EMAIL: exact primary Gmail/Workspace address
- LEVELUPOS_GMAIL_CLIENT_ID and LEVELUPOS_GMAIL_CLIENT_SECRET: from the web client
- LEVELUPOS_GMAIL_REDIRECT_URI: exact registered callback
- LEVELUPOS_GMAIL_ENCRYPTION_KEY: a distinct random 32-byte base64 key per deployment environment, e.g. openssl rand -base64 32; do not rotate without disconnect/reconnect
- LEVELUPOS_GMAIL_SYNC_ENABLED: true only after connected-account and preview tests pass.
- Existing Supabase service role and CRON_SECRET remain server-only.

If the business address is merely a send-as alias of a different Google mailbox, the app deliberately rejects the different primary profile instead of silently sending as another identity. Additional alias verification would be needed; do not bypass the primary identity check.

Apply the new migration in the isolated preview database first and run scripts/test-gmail-db.sql (all fixtures roll back). The two Gmail tables use RLS with no client policies and explicit revoked anon/authenticated privileges, so the expected advisor notice is 'RLS enabled but no policies'; the service role is the only accessor. RPCs are security invoker and callable only by service_role. Token encryption uses AES-256-GCM with owner/mailbox-associated data. OAuth uses PKCE, one-time authorization code, encrypted HttpOnly SameSite state, ten-minute expiry, current verified LevelUp session, explicit expected Google profile, and revocation on disconnect.

## Workflow
Open Sales & proposals from Business Command Center. Connect Gmail; grant permissions with the intended account. Approve a saved prospect email, then press Send approved email and Confirm & send. Never send test fixture records to real prospects. Google acceptance is not delivery or read confirmation. A successful receipt advances contact and clears the approval. Delivery uncertainty, pending reservation, or version conflict blocks automatic resend. View conversation & sync replies checks existing tracked Gmail threads and can reconcile a lost provider receipt using the generated Message-ID. Unresolved attempts remain blocked for manual reconciliation; there is no unsafe reset or retry button. Cold outreach pauses on replies; exact single-line unsubscribe requests are marked opt-out, other opt-outs must be recorded manually. Native Gmail history begins with native sends; existing manual contacts remain manual. Chief can prepare and approve existing sales drafts but cannot send mail by voice.

## Release validation
Before merging/deploying, verify isolated preview only: configure OAuth client with correct preview callback and authorized account, check signed-out and wrong-mailbox denial, Google consent + refresh, one self-addressed explicitly approved test email (never a prospect), confirm exactly one Gmail Sent item and exact CRM touch receipt, reply and sync, disconnect/revoke. Repeat on 390×844 and 1440×900; check in a real mobile browser if available. Apply reviewed migration to production only after preview sign-off, add production secrets through Vercel, merge/deploy, then smoke test the production connection with the intended business mailbox. OAuth testing with synthetic providers does not verify live Google consent or delivery. Do not enable a paid API tier.

Local tests:
- node --test scripts/test-gmail-domain.mjs scripts/test-sales-domain.mjs scripts/test-business.mjs
- npm exec --package=tsx -- tsx --test scripts/test-gmail-server.ts
- npx next typegen && npx tsc --noEmit
- scripts/test-gmail-db.sql against isolated preview after the new migration.

For the synthetic browser fixture, temporarily create `src/app/gmail-test-fixture/page.tsx` containing `import SalesCommandCenter from '../levelupos/sales/SalesCommandCenter'; export default function Fixture(){return <SalesCommandCenter/>;}`, start local Next with dummy Supabase environment and port 3030, and run `node scripts/test-gmail-ui.cjs` with Playwright installed outside the application (optional PLAYWRIGHT_MODULE and CHROMIUM_EXECUTABLE env). All Gmail/CRM browser API calls are intercepted with synthetic responses. Delete the temporary route immediately; it must never be committed/deployed. Preview migration/rollback fixture passed; browser fixture passed at 390×844 and 1440×900. Native provider test uses mocked Google responses; a live send is not tested.
