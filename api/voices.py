"""GET /api/voices — full Edge Neural voice catalogue."""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from fastapi import FastAPI
from fastapi.responses import JSONResponse

from tts_core import add_cors, voices_payload

app = FastAPI()
add_cors(app)


@app.api_route("/{path:path}", methods=["GET"])
def voices(path: str = "") -> JSONResponse:
    return JSONResponse(voices_payload())
