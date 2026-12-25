#!/usr/bin/env bash
# One-time Codespace setup: installs the Ulrion Voice backend and caches the model
# files inside the persistent workspace so later restarts start instantly.
set -euo pipefail
cd "$(dirname "$0")/.."

# onnxruntime needs libgomp; the Python devcontainer image normally has it.
if ! ldconfig -p 2>/dev/null | grep -q 'libgomp\.so\.1'; then
  sudo apt-get update
  sudo apt-get install -y --no-install-recommends libgomp1
fi

if [ ! -x .venv/bin/python ]; then
  python3 -m venv .venv
fi
.venv/bin/python -m pip install --upgrade pip
.venv/bin/pip install -r backend/requirements.txt

mkdir -p .cache/models
MODEL_DIR="$PWD/.cache/models" .venv/bin/python - <<'PY'
import sys
sys.path.insert(0, "backend")
import app  # noqa: E402  (reads MODEL_DIR from the environment)
from app import MODEL_FILE, VOICES_FILE, _ensure_file  # noqa: E402

model = _ensure_file(MODEL_FILE)
voices = _ensure_file(VOICES_FILE)
print(f"Model files ready in {model.parent} ({model.stat().st_size // 2**20} MB + {voices.stat().st_size // 2**20} MB)")
PY

echo "Ulrion Voice Codespace setup complete."
