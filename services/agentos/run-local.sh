#!/bin/sh
# Run from any directory. Configure the ignored .env before starting.
set -eu
cd "$(dirname "$0")"
if [ ! -f .env ]; then
  echo "Configure services/agentos/.env using .env.example first." >&2
  exit 1
fi
if [ ! -x .venv/bin/python ]; then
  echo "Create .venv with Python 3.11+ and install requirements.txt first." >&2
  exit 1
fi
exec .venv/bin/python -m uvicorn app:app --env-file .env --host 127.0.0.1 --port "${PORT:-8000}" --workers 1
