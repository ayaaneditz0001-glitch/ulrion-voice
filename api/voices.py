"""GET /api/voices — full Edge Neural voice catalogue."""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from tts_core import add_cors, require_user, voices_payload

app = FastAPI()
add_cors(app)


@app.api_route("/{path:path}", methods=["GET"])
async def voices(request: Request, path: str = "") -> JSONResponse:
    await require_user(request)
    return JSONResponse(voices_payload())
