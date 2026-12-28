# Chief of Staff · LevelUpOS

A private, authenticated, full-access dashboard and global voice launcher. Existing six scheduled agents remain the research producers. No new model provider, AI API key or recurring paid job.

## Features

- Daily plan at `/levelupos/chief-of-staff`, with a compact top-three list on Dashboard. The full page has priorities, deadlines, tasks, agents and delegated answers tabs.
- The gold **Chief** microphone button is mounted in the root layout. Every signed-in full-access page has it; sign-in, guest, preview and non-full-access pages never expose private planning data.
- The gold microphone button explicitly starts a hands-free session: a final utterance sends automatically, Chief replies aloud with native speech synthesis, and recognition restarts only after playback finishes. End the session by saying “stop conversation”, tapping End voice session, or closing the modal. Sessions pause on page hide, permission/service failure, bounded silence or a timeout; they never run in the background. Use “Dictate then review” for a single transcript that requires Send, or type a message. Audio may be processed by the browser’s speech service. On browsers that do not permit automatic recognition restart, tap Start conversation or use keyboard dictation.
- Daily plan recomputes on open/focus and every minute while visible; a successful command also refreshes the current page through a local event. Separate devices read the same owner-scoped database. An unavailable individual report does not suppress other agents.
- Urgent and overdue deadlines outrank discretionary work. User focus provides a ranking boost, not a new agent run. Reviewed recommendations disappear from today's priorities, but hard deadlines remain.
- All six agents provide existing report data. Sales uses up to five new prospects and 200 contacted prospects; career, funding and contracting use up to 100 loaded records each. Finance and market reports are dated snapshots, not live financial values. Coverage may be incomplete. Verify dates and closing times at the original sources.
- Questions route to the existing inbox and are answered by the scheduled agents, with existing notification behavior; fresh research is not synchronous. Context instructions are append-only and preserve the enabled setting. Tasks, focus and review state persist; conversation memory persists privately across sessions and devices when enabled.

## Commands

- “Brief me”, “What should I do today?”, “What are my deadlines?”, “Agent status”, “How are my finances?”
- “Remind me to review my resume by tomorrow”, “Add sales task: Review five prospects due today”
- “Complete task: Review resume”, “Reopen task: Review resume”, “Prioritize task: Review resume”
- “Move task: Review resume to 2027-01-04”, “Focus on sales today”, “Clear focus”
- “Ask career: Which verified job should I research first?”
- “Add sales context: Prioritize small law firms hiring intake staff.”

Conversation context supports follow-ups referring to the most recently confirmed task or selected agent, e.g. “tomorrow” after Chief asks for a due date, “move it to Friday”, “mark it done”, “make it high priority”, “what about career?” and “ask them to find new jobs”. The latest context restores across sessions when memory is enabled. Ambiguous requests prompt for the actual task or agent. A current session can still keep context with memory paused.

### Conversation memory and natural requests

- Chief recognizes everyday phrasings such as “What is on my plate today?”, “Could you put prepare the demo on my list for tomorrow?”, “Any updates from sales?”, “I took care of the outreach emails” and “Tomorrow, and make it high priority” (one task update, not a batch of inferred actions).
- The conversation remembers the latest 100 exchanges (the most recent 15 reopen in the UI), and up to 50 separate notes. “Remember that I prefer morning outreach” saves a note; “What do you remember about me?” lists explicit notes; “What did we talk about sales?” retrieves matching saved excerpts. Facts are not inferred from agent reports. Keyword recall is not semantic search, and preferences are not automatically sent to agents.
- Memory is on by default for full-access users. Open **Memory** in the voice dialog to pause saving/recall, inspect or forget notes, clear conversation history, or clear all history and notes. Deletion requires an explicit UI confirmation. Pausing does not delete existing memory. Clearing Chief memory does not delete task, focus, or agent context records. A forgotten note may still be mentioned in an independently saved conversation; clear history as well if desired.
- No audio is stored by LevelUpOS. Browser speech recognition may use the browser provider's speech service. The app has a conservative guard for obvious credential patterns, but users should avoid speaking credentials or other confidential data. The recent history cap avoids unbounded storage growth; notes are never pruned automatically.
- The natural language rules run on the existing app backend, with no model inference, paid LLM API, new agent job or model download. Generic open-ended chat and research beyond supported commands/loaded memory are not equivalent to a large conversational model; Chief asks for clarification or delegates research to the existing scheduled agents.

The $0-added-API implementation is a bounded command interpreter, not unrestricted conversational AI. Unsupported/ambiguous requests guide the user to supported actions. No direct trades, transfers, emails, bids or applications are executed. Federal notices remain research-only; context changes never authorize external actions.

## Database and security

The additive migrations add owner-only tasks, daily focus and reviews, plus a nullable unique request ID for delegated questions. Conversation memory adds owner-only `levelupos_chief_memory` and `levelupos_chief_memory_settings` with scoped select/insert/delete policies, column-limited settings updates, pause-aware insert policy, bounded history retention, and an invoker-only trigger. The app stores successful conversation turns and clarifying replies, excluding dedicated memory-management/recall requests and obvious credential patterns. Server routes verify identity/full access, scope every query to the authenticated user and use the user's Supabase client. No service-role credential is added. Tasks use optimistic versions. Question/task creation can retry an identical request ID. Context writes compare the previous timestamp. The DB provides RLS independently of app authorization.

Apply the reviewed migration before deploying code. In an isolated preview, ensure the existing agent inbox migration has already run. The dedicated Sales Preview DB was missing the inbox table; for verification, the exact existing inbox schema was added in preview only before applying the Chief migration, then the owner/RLS test was run with temporary fixture users in a rolled-back transaction.

## Verification

- `node --test scripts/test-chief.mjs`: fourteen domain/read-adapter, contextual follow-up, natural request and memory-intent tests.
- Strict TypeScript check of the changed code and dependencies, using the repo target.
- Desktop 1440×900 and mobile 390×844 browser E2E in a local Next.js fixture harness using the actual Chief UI and API handlers, with mocked user/data adapters and simulated speech recognition: global launcher across page navigation, transcript submission, task save/reschedule/complete, cross-device state, context and delegation, no horizontal overflow; dialog fits mobile viewport.
- Hands-free regression: six consecutive desktop turns from one tap (create, date follow-up, prioritize, complete, agent status, delegation), spoken stop, manual dictate/review and global launcher. Mobile 390×844: cross-device saved task, auto re-listen, no overlapping simulated recognition/playback, silent replies, explicit stop, page-hide pause, permission denial and bounded no-speech retries. Local fixture harness uses real UI/API code with simulated browser speech and owner-scoped data fixtures. No schema changes required for this update.
- Conversation memory regression: local fixture desktop and 390×844 mobile with actual Chief UI/API handlers, mocked account/data and simulated speech: natural requests, persistent note, reload and cross-device restore, compound deadline/priority update, keyword recall, pause/resume, note deletion, clear history, hands-free follow-up and retained tasks. Production migration `20261228051650_levelupos_chief_conversation_memory` applied and RLS/anon privilege checks passed; isolated preview transaction verified owner RLS, cross-user insert/delete isolation, cap, pause enforcement and selective deletion. Security advisors found no new issues in preview.
- Actual isolated Supabase transaction: task CRUD/focus/review, owner security, cross-account read/write rejection and question idempotency. Rolled back.
- Production migration applied and catalog RLS verified. No personal data fixtures inserted in production.

A physical iPhone microphone, browser speech-service availability and native PWA behavior still require the actual signed-in device. Test command: "Remind me to test Chief by tomorrow"; after saving, open Dashboard and verify the task, then complete it.
