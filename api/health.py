"""GET /api/health — readiness info (rewritten from /health)."""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from fastapi import FastAPI
from fastapi.responses import JSONResponse

from tts_core import add_cors, health_payload

app = FastAPI()
add_cors(app)


@app.api_route("/{path:path}", methods=["GET"])
def health(path: str = "") -> JSONResponse:
    return JSONResponse(health_payload())
