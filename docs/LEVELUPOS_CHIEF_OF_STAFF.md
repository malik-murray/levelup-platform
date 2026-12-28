# Chief of Staff · LevelUpOS

A private, authenticated, full-access dashboard and global voice launcher. Existing six scheduled agents remain the research producers. No new model provider, AI API key or recurring paid job.

## Features

- Daily plan at `/levelupos/chief-of-staff`, with a compact top-three list on Dashboard. The full page has priorities, deadlines, tasks, agents and delegated answers tabs.
- The gold **Chief** microphone button is mounted in the root layout. Every signed-in full-access page has it; sign-in, guest, preview and non-full-access pages never expose private planning data.
- Native browser speech recognition transcribes a single utterance; text entry and keyboard dictation work if recognition is unavailable. Optional browser speech synthesis reads replies. Auto-send is off until explicitly enabled. Review dictated text before committing app changes. Audio may be processed by the browser's speech service.
- Daily plan recomputes on open/focus and every minute while visible; a successful command also refreshes the current page through a local event. Separate devices read the same owner-scoped database. An unavailable individual report does not suppress other agents.
- Urgent and overdue deadlines outrank discretionary work. User focus provides a ranking boost, not a new agent run. Reviewed recommendations disappear from today's priorities, but hard deadlines remain.
- All six agents provide existing report data. Sales uses up to five new prospects and 200 contacted prospects; career, funding and contracting use up to 100 loaded records each. Finance and market reports are dated snapshots, not live financial values. Coverage may be incomplete. Verify dates and closing times at the original sources.
- Questions route to the existing inbox and are answered by the scheduled agents, with existing notification behavior; fresh research is not synchronous. Context instructions are append-only and preserve the enabled setting. Tasks, focus and review state persist; chat text in the modal is session-local.

## Commands

- “Brief me”, “What should I do today?”, “What are my deadlines?”, “Agent status”, “How are my finances?”
- “Remind me to review my resume by tomorrow”, “Add sales task: Review five prospects due today”
- “Complete task: Review resume”, “Reopen task: Review resume”, “Prioritize task: Review resume”
- “Move task: Review resume to 2027-01-04”, “Focus on sales today”, “Clear focus”
- “Ask career: Which verified job should I research first?”
- “Add sales context: Prioritize small law firms hiring intake staff.”

The $0-added-API implementation is a bounded command interpreter, not unrestricted conversational AI. Unsupported/ambiguous requests guide the user to supported actions. No direct trades, transfers, emails, bids or applications are executed. Federal notices remain research-only; context changes never authorize external actions.

## Database and security

The additive migration adds owner-only tasks, daily focus and reviews, plus a nullable unique request ID for delegated questions. Server routes verify identity/full access, scope every query to the authenticated user and use the user's Supabase client. No service-role credential is added. Tasks use optimistic versions. Question/task creation can retry an identical request ID. Context writes compare the previous timestamp. The DB provides RLS independently of app authorization.

Apply the reviewed migration before deploying code. In an isolated preview, ensure the existing agent inbox migration has already run. The dedicated Sales Preview DB was missing the inbox table; for verification, the exact existing inbox schema was added in preview only before applying the Chief migration, then the owner/RLS test was run with temporary fixture users in a rolled-back transaction.

## Verification

- `node --test scripts/test-chief.mjs`: nine domain/read-adapter tests.
- Strict TypeScript check of the changed code and dependencies, using the repo target.
- Desktop 1440×900 and mobile 390×844 browser E2E in a local Next.js fixture harness using the actual Chief UI and API handlers, with mocked user/data adapters and simulated speech recognition: global launcher across page navigation, transcript submission, task save/reschedule/complete, cross-device state, context and delegation, no horizontal overflow; dialog fits mobile viewport.
- Actual isolated Supabase transaction: task CRUD/focus/review, owner security, cross-account read/write rejection and question idempotency. Rolled back.
- Production migration applied and catalog RLS verified. No personal data fixtures inserted in production.

A physical iPhone microphone, browser speech-service availability, native PWA behavior and authenticated live account smoke test still require the actual signed-in device. Test command: "Remind me to test Chief by tomorrow"; after saving, open Dashboard and verify the task, then complete it.
