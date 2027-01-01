# LevelUpOS AgentOS deployment (local-only)

The existing Next.js/Vercel app owns authentication and access checks. AgentOS
on Railway runs a bounded, persisted, rule-based workout queue. Both the
Railway runtime and Vercel fallback are local-only: no provider clients, tokens,
external model calls or AI API credentials are needed. The planner handles
5–60 minute beginner, low-impact walking, mobility and equipment-free workouts.
It fails closed on medical limitations and unsupported exercise types rather
than pretending to personalize them. Results are plain text, not rehabilitation.

## Railway
- Source: repository main (or isolated integration branch), root
  `/services/agentos`, Dockerfile path `/services/agentos/Dockerfile`.
- Run one replica, one Uvicorn worker, no deployment overlap. No cron or sleep
  mode for this persistent worker. Set /healthz and 120s deploy timeout.
- Existing Railway JSON config is legacy; configure these settings in Railway.
- Server variables:
  - `OS_SECURITY_KEY`: random 32+ character server-only secret.
  - `DATABASE_URL`: PostgreSQL URL with TLS, a dedicated limited LOGIN role, no
    superuser / service-role credentials. Use an existing Supabase database
    with a dedicated non-public schema, not the shared app tables.
  - `LEVELUPOS_DB_SCHEMA`: dedicated restricted schema, e.g. levelupos_private.
  - `LEVELUPOS_USER_DAILY_LIMIT` (default 5) and
    `LEVELUPOS_GLOBAL_DAILY_LIMIT` (default 25); zero pauses submissions.
- Grant only the required schema CREATE/USAGE permissions and test that the role
  cannot access unrelated app tables. Do not expose this schema via Data API.
- Generate public HTTPS endpoint; all paths except /healthz require bearer key.
  /levelupos/health verifies queue, DB and local-only execution mode.

## Vercel
Configure `LEVELUPOS_AGENTOS_URL` and `LEVELUPOS_AGENTOS_KEY` server-only on an
isolated preview first. Do not set NEXT_PUBLIC_ variables or share production
credentials with preview. With both remote values absent and the existing cron
secret present, the Supabase/Vercel fallback runs the same local-only planner.
With a remote backend configured, the server checks authenticated readiness and
explicit local-only mode before submitting. Legacy local workout history is
retained in the existing database and merged into reads; remote queues remain
separate. Do not switch while old jobs are queued or running.
Preview test: valid synthetic request, completed result, two zero-cost events,
idempotency, missing/invalid authorization, no cross-user data and refresh
persistence. Then switch production endpoint/key with production-only secrets.

## Local verification
Python 3.12:
```sh
cd services/agentos
python -m venv .venv
.venv/bin/pip install -r requirements.txt pytest httpx
.venv/bin/python -m pytest tests -q
```
Tests use temporary SQLite, fake worker outcomes and a local planner, no model
credentials. For local manual execution copy .env.example to ignored .env,
supply SQLite URL, empty schema and a shared key, then run run-local.sh.
For production test PostgreSQL separately; never use SQLite on ephemeral
production infrastructure. Configure resource and workspace usage limits.
The cost ledger records 0 input and output tokens and $0 for validated local
events. Railway compute charges remain separate.

## Scope
This service is the Manager/Workout execution slice only. Other Level Up
agents continue to use their existing workflows. A general agent scheduler,
additional jobs, independent health monitoring, backups and retention controls
are separate requirements before expanding beyond the personal pilot.
