#!/usr/bin/env bash
# Runs on every Codespace start: launches the FastAPI backend in the background
# on port 7860, which Codespaces forwards publicly once the port is shared.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ ! -x .venv/bin/python ]; then
  # On first creation postStartCommand can run before setup finishes; the
  # postCreateCommand chain (setup.sh && start.sh) will launch the backend.
  echo "Ulrion Voice .venv not ready yet — skipping auto-start (run .devcontainer/setup.sh first)."
  exit 0
fi

# Already healthy (e.g. postAttachCommand after postStartCommand): leave it alone.
if curl -fsS -m 2 http://127.0.0.1:7860/health >/dev/null 2>&1; then
  echo "Ulrion Voice backend already running on port 7860."
  exit 0
fi

# Stop an older instance from a previous start, if any.
pkill -f "uvicorn app:app" 2>/dev/null || true

mkdir -p .cache/models
export MODEL_DIR="$PWD/.cache/models"
export HOST=0.0.0.0
export PORT=7860

nohup .venv/bin/python -m uvicorn app:app \
  --app-dir backend --host 0.0.0.0 --port 7860 \
  >> /tmp/vocalis-backend.log 2>&1 &
disown

echo "Ulrion Voice backend starting on port 7860 (logs: /tmp/vocalis-backend.log)"
