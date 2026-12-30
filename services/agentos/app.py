"""LevelUpOS: authenticated AgentOS runtime with a bounded, persisted work queue.

Deploy exactly ONE replica and ONE uvicorn worker. Pending jobs survive restarts;
interrupted jobs fail visibly rather than silently repeating work.
"""
import asyncio
import contextlib
import json
import logging
import os
import secrets
import re
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from uuid import UUID, uuid4

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import Column, Float, MetaData, String, Table, Text, create_engine, func, select

logger = logging.getLogger(__name__)
KEY = os.environ.get("OS_SECURITY_KEY", "")
if len(KEY) < 32:
    raise RuntimeError("Set OS_SECURITY_KEY to a random secret of at least 32 characters")
DATABASE_URL = os.environ.get("DATABASE_URL", "")
if not DATABASE_URL:
    raise RuntimeError("DATABASE_URL is required (persistent PostgreSQL in production)")
if DATABASE_URL.startswith(("postgres://", "postgresql://")):
    DATABASE_URL = "postgresql+psycopg://" + DATABASE_URL.split("://", 1)[1]
engine = create_engine(DATABASE_URL, pool_pre_ping=True, **({"pool_size": 2, "max_overflow": 0} if DATABASE_URL.startswith("postgresql") else {}))
SCHEMA = os.environ.get("LEVELUPOS_DB_SCHEMA") or None
if engine.dialect.name == "postgresql" and (not SCHEMA or not re.fullmatch(r"[a-z][a-z0-9_]{0,62}", SCHEMA) or SCHEMA == "public"):
    raise RuntimeError("Set LEVELUPOS_DB_SCHEMA to a dedicated private schema")
metadata = MetaData(schema=SCHEMA)
jobs = Table(
    "levelupos_jobs", metadata,
    Column("id", String, primary_key=True),
    Column("user_id", String, nullable=False, index=True),
    Column("request_id", String, nullable=False, unique=True),
    Column("status", String, nullable=False),
    Column("request", Text, nullable=False),
    Column("output", Text), Column("error", Text),
    Column("created_at", Float, nullable=False),
    Column("updated_at", Float, nullable=False),
)
usage_events = Table(
    "levelupos_model_events", metadata,
    Column("event_key", String, primary_key=True),
    Column("user_id", String, nullable=False, index=True),
    Column("job_id", String, nullable=False, index=True),
    Column("created_at", Float, nullable=False),
    Column("metrics", Text, nullable=False),
)
MODEL = "local-rule-planner-v1"
POLL_SECONDS = 5


def now():
    return datetime.now(timezone.utc).timestamp()


def public_job(row):
    return {key: row[key] for key in (
        "id", "status", "request", "output", "error", "created_at", "updated_at"
    )}


def recover_interrupted(db):
    # A new deployment must not fail a still-running request in the old process.
    # Execution is bounded at 180 seconds; the extra minute allows shutdown drift.
    db.execute(jobs.update().where(
        jobs.c.status == "running", jobs.c.updated_at < now() - 240,
    ).values(status="failed", error="Backend interrupted this run. Review before retrying.", updated_at=now()))


class AgentExecutionError(RuntimeError):
    """A safe, actionable failure message; never include raw provider errors."""


def manager_brief(prompt):
    """A conservative deterministic parser; no model, network or external tools."""
    lower = prompt.lower()
    if re.search(r"\b(injur\w*|rehab\w*|pain|surgery|pregnan\w*|fractur\w*|dislocat\w*|medical|dizz\w*|hurt|limitation\w*|avoid|can't|cannot|no jumping|no squats|no push\W?ups)\b", lower):
        raise AgentExecutionError("This request mentions a limitation or medical concern. The local planner cannot safely personalize around it; clarify permitted movements with a qualified professional before requesting a general workout.")
    match = re.search(r"\b(\d{1,3})\s*[- ]?\s*(?:minutes?|mins?|min)\b", lower)
    words = {"five": 5, "ten": 10, "fifteen": 15, "twenty": 20, "thirty": 30, "forty": 40, "forty-five": 45, "sixty": 60}
    words_match = re.search(r"\b(" + "|".join(sorted(words, key=len, reverse=True)) + r")\s*[- ]?\s*minutes?\b", lower)
    requested = int(match.group(1)) if match else words[words_match.group(1)] if words_match else 20
    if requested < 5 or requested > 60:
        raise AgentExecutionError("The local planner supports workouts from 5 to 60 minutes. Please request that range.")
    if not re.search(r"\b(workout|exercise|fitness|training|cardio|strength|walk\w*|bodyweight|mobility|warm.?up|stretch\w*)\b", lower):
        raise AgentExecutionError("The local planner supports general exercise requests only.")
    if re.search(r"\b(barbell|deadlift|bench press|marathon|sprint|hiit|heavy|advanced|dumbbell|kettlebell|gym machine|treadmill|cycle|cycling|swim|rowing|bike|resistance band)\b", lower):
        raise AgentExecutionError("The local planner currently supports low-impact walking, general mobility and equipment-free beginner workouts only. Please request one of those options.")
    kind = "mobility" if re.search(r"\b(mobility|stretch\w*)\b", lower) else "walk" if re.search(r"\b(walk\w*|cardio)\b", lower) else "bodyweight"
    return requested, kind, match is None and words_match is None


def local_plan(brief):
    duration, kind, defaulted = brief
    warm = min(5, max(1, duration // 5))
    cool = warm
    main = duration - warm - cool
    lines = [
        f"Local beginner {kind} workout — {duration} minutes",
        "Assumptions: adult, no equipment required, no known exercise restrictions; comfortable effort.",
    ]
    if defaulted:
        lines.append("No duration was specified; using 20 minutes.")
    lines.append(f"Warm-up ({warm} min): easy marching or walking, gentle arm movements.")
    if kind == "walk":
        lines.append(f"Main ({main} min): comfortable walking; ease your pace or pause as needed. Keep enough breath to speak.")
    elif kind == "mobility":
        lines.append(f"Main ({main} min): repeat gentle shoulder circles, ankle circles and comfortable standing or seated reaches. Change movements every minute and rest as needed. Avoid forcing range.")
    else:
        lines.append(f"Main ({main} min): repeat 1 minute each of comfortable marching, shallow sit-to-stands from a stable chair, wall push-ups and rest. Stop when the allotted time ends; skip any uncomfortable movement.")
    lines.extend([f"Cool-down ({cool} min): slow walking or gentle seated movement and relaxed breathing.",
                  "Keep the effort easy to moderate. Stop if you feel pain, dizziness or unusual shortness of breath. This is a general exercise template, not individualized training or rehabilitation.",
                  "Generated locally; no external AI or token charges."])
    return "\n".join(lines)


def record_local_event(user_id, job_id, phase):
    with engine.begin() as db:
        db.execute(usage_events.insert().values(
            event_key=f"{phase}:{job_id}", user_id=str(user_id), job_id=str(job_id),
            created_at=now(), metrics=json.dumps(dict(model=MODEL, input_tokens=0, output_tokens=0, cache_read_tokens=0))))


async def execute_workout(prompt, user_id, job_id):
    brief = manager_brief(prompt)
    record_local_event(user_id, job_id, "manager")
    plan = local_plan(brief)
    record_local_event(user_id, job_id, "workout")
    return plan


async def worker():
    while True:
        with engine.begin() as db:
            recover_interrupted(db)
            row = db.execute(select(jobs).where(jobs.c.status == "queued")
                             .order_by(jobs.c.created_at).limit(1)
                             .with_for_update(skip_locked=True)).mappings().first()
            if row:
                db.execute(jobs.update().where(jobs.c.id == row["id"])
                           .values(status="running", updated_at=now()))
        if not row:
            await asyncio.sleep(POLL_SECONDS)
            continue
        try:
            output = await asyncio.wait_for(
                execute_workout(row["request"], row["user_id"], row["id"]), timeout=180,
            )
            values = {"status": "completed", "output": output, "error": None}
        except asyncio.CancelledError:
            raise
        except AgentExecutionError as error:
            logger.warning("Agent run failed: %s", row["id"])
            values = {"status": "failed", "output": None, "error": str(error)}
        except Exception:
            # Never expose internal exceptions, credentials or prompts through an API error.
            logger.warning("Agent run failed: %s", row["id"])
            values = {"status": "failed", "error": "Run failed or timed out. Review before submitting again."}
        with engine.begin() as db:
            db.execute(jobs.update().where(jobs.c.id == row["id"])
                       .values(**values, updated_at=now()))


@asynccontextmanager
async def lifespan(_app):
    metadata.create_all(engine)
    with engine.begin() as db:
        recover_interrupted(db)
    task = asyncio.create_task(worker())
    _app.state.worker = task
    try:
        yield
    finally:
        task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await task


api = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


class Submission(BaseModel):
    model_config = ConfigDict(extra="forbid")
    user_id: UUID
    request_id: UUID
    message: str = Field(min_length=10, max_length=2000)


@api.get("/levelupos/health")
async def health(request: Request):
    with engine.connect() as db:
        db.execute(select(1))
    task = getattr(request.app.state, "worker", None)
    ready = task is not None and not task.done()
    return JSONResponse({"ready": ready, "execution_mode": "local", "paid_ai": False}, status_code=200 if ready else 503)


@api.get("/levelupos/jobs")
def list_jobs(user_id: UUID):
    with engine.connect() as db:
        rows = db.execute(select(jobs).where(jobs.c.user_id == str(user_id))
                          .order_by(jobs.c.created_at.desc()).limit(20)).mappings()
        items = [public_job(row) for row in rows]
        events = db.execute(select(usage_events).where(
            usage_events.c.user_id == str(user_id),
            usage_events.c.job_id.in_([item["id"] for item in items]))).mappings()
        return {"jobs": items, "usage": [
            dict(event_key=e["event_key"], created_at=e["created_at"], **json.loads(e["metrics"]))
            for e in events]}


@api.post("/levelupos/jobs", status_code=202)
def submit(body: Submission):
    user_id, request_id = str(body.user_id), str(body.request_id)
    # Single replica plus a DB row lock serializes submissions (including daily caps).
    with engine.begin() as db:
        if engine.dialect.name == "postgresql":
            from sqlalchemy import text
            db.execute(text("SELECT pg_advisory_xact_lock(68420719)"))
        existing = db.execute(select(jobs).where(jobs.c.request_id == request_id)).mappings().first()
        if existing:
            if existing["user_id"] != user_id:
                raise HTTPException(409, "Request ID is already in use")
            return public_job(existing)
        active = db.execute(select(jobs.c.id).where(
            jobs.c.user_id == user_id, jobs.c.status.in_(["queued", "running"]),
        )).first()
        if active:
            raise HTTPException(409, "You already have an active run")
        midnight = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0).timestamp()
        today = select(func.count()).select_from(jobs).where(jobs.c.created_at >= midnight)
        total = db.scalar(today)
        user_total = db.scalar(today.where(jobs.c.user_id == user_id))
        if total >= int(os.environ.get("LEVELUPOS_GLOBAL_DAILY_LIMIT", "25")) or user_total >= int(os.environ.get("LEVELUPOS_USER_DAILY_LIMIT", "5")):
            raise HTTPException(429, "Daily run limit reached; resets at midnight UTC")
        row = dict(id=str(uuid4()), user_id=user_id, request_id=request_id,
                   status="queued", request=body.message, output=None, error=None,
                   created_at=now(), updated_at=now())
        db.execute(jobs.insert().values(**row))
        return public_job(row)


app = api


@app.middleware("http")
async def require_service_key(request: Request, call_next):
    # Protect all routes; no native model execution endpoints are registered.
    # Railway probes only the minimal /healthz route.
    if request.url.path == "/healthz":
        return JSONResponse({"status": "ok"})
    provided = request.headers.get("authorization", "")
    if not secrets.compare_digest(provided, f"Bearer {KEY}"):
        return JSONResponse({"detail": "Unauthorized"}, status_code=401)
    return await call_next(request)

