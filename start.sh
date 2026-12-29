#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT_DIR"

if [ ! -f ".env" ]; then
  cp .env.example .env
  echo "Created .env from .env.example (edit .env to add an LLM API key if desired)."
fi

if [ ! -d ".venv" ]; then
  echo "Creating Python virtual environment..."
  python3 -m venv .venv
fi

source .venv/bin/activate
pip install -q -r requirements.txt

if [ ! -d "frontend/dist" ]; then
  echo "Building React frontend (first run)..."
  (cd frontend && npm install && npm run build)
fi

PORT_VAL="${PORT:-8000}"
echo "Starting M-ORG at http://localhost:${PORT_VAL}"
exec uvicorn backend.main:app --host 0.0.0.0 --port "${PORT_VAL}"
