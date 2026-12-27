"""Shared helpers for the Vercel Edge Neural TTS functions."""

from __future__ import annotations

import asyncio
import os
import time
from collections import OrderedDict
from typing import Any

from fastapi import HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

try:
    from tts_voices import VOICES
except ImportError:  # pragma: no cover
    import sys
    from pathlib import Path

    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    from tts_voices import VOICES

VERSION = "1.0.0"
MAX_TEXT_LENGTH = 5000
EDGE_PREFIX = "edge:"
EDGE_TTS_TIMEOUT = max(5.0, float(os.getenv("EDGE_TTS_TIMEOUT", "45")))
API_KEY = os.getenv("API_KEY", "").strip()
CACHE_SIZE = 16
STARTED_AT = time.time()

VOICE_IDS = {v["id"] for v in VOICES}
CACHE: "OrderedDict[str, bytes]" = OrderedDict()

ALLOWED_ORIGINS = [
    o.strip() for o in os.getenv("ALLOWED_ORIGINS", "*").split(",") if o.strip()
]
EXPOSE_HEADERS = "X-Duration-Seconds,X-Voice,X-Audio-Format,X-Generation-Time,X-Cached"


class TTSRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=MAX_TEXT_LENGTH)
    voice: str = Field("edge:en-US-AvaNeural", max_length=80)
    speed: float = Field(1.0, ge=0.5, le=2.0)
    lang: str | None = Field(None, max_length=10)


def add_cors(app: Any) -> None:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=ALLOWED_ORIGINS,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["*"],
        expose_headers=[h.strip() for h in EXPOSE_HEADERS.split(",")],
    )


def check_api_key(request: Request) -> None:
    if not API_KEY:
        return
    supplied = request.headers.get("x-api-key", "").strip()
    auth = request.headers.get("authorization", "")
    if auth.lower().startswith("bearer "):
        supplied = auth[7:].strip()
    if supplied != API_KEY:
        raise HTTPException(status_code=401, detail="Invalid or missing API key.")


def edge_rate(speed: float) -> str:
    pct = max(-50, min(100, int(round((speed - 1.0) * 100))))
    return f"{pct:+d}%"


async def synthesize_edge(text: str, short_name: str, speed: float) -> bytes:
    try:
        import edge_tts
    except ImportError as exc:  # pragma: no cover
        raise RuntimeError("edge-tts is not installed on this server.") from exc

    communicate = edge_tts.Communicate(text, short_name, rate=edge_rate(speed))
    chunks: list[bytes] = []

    async def _collect() -> None:
        async for chunk in communicate.stream():
            if chunk.get("type") == "audio" and chunk.get("data"):
                chunks.append(chunk["data"])

    try:
        await asyncio.wait_for(_collect(), timeout=EDGE_TTS_TIMEOUT)
    except asyncio.TimeoutError as exc:
        raise RuntimeError("The Edge neural voice timed out. Please try again.") from exc
    data = b"".join(chunks)
    if not data:
        raise RuntimeError("The Edge neural voice returned no audio. Try another voice.")
    return data


def service_info() -> dict[str, Any]:
    return {
        "name": "Ulrion Voice TTS API",
        "version": VERSION,
        "status": "ready",
        "endpoints": {
            "health": "GET /health",
            "voices": "GET /api/voices",
            "speak": 'POST /api/tts  {"text": "...", "voice": "edge:en-US-AvaNeural", "speed": 1.0}',
        },
        "model": f"{len(VOICES)} Microsoft Edge Neural voices (unofficial edge-tts client)",
        "providers": ["Microsoft Edge Neural (edge-tts)"],
    }


def health_payload() -> dict[str, Any]:
    return {
        "status": "ready",
        "ready": True,
        "version": VERSION,
        "model": "Edge Neural",
        "model_name": "Microsoft Edge Neural (309 voices)",
        "uptime_seconds": round(time.time() - STARTED_AT, 1),
        "load_seconds": 0.0,
        "max_text_length": MAX_TEXT_LENGTH,
        "voice_count": len(VOICES),
        "kokoro_voice_count": 0,
        "edge_voice_count": len(VOICES),
        "auth_required": bool(API_KEY),
    }


def voices_payload() -> dict[str, Any]:
    langs: "OrderedDict[str, dict[str, Any]]" = OrderedDict()
    for v in VOICES:
        key = v.get("group") or v.get("language") or "en"
        if key not in langs:
            langs[key] = {
                "code": key,
                "name": v.get("group_name") or v.get("language_name") or key,
                "flag": v.get("group_flag") or v.get("flag") or "🌐",
                "count": 0,
            }
        langs[key]["count"] += 1
    return {
        "voices": VOICES,
        "languages": list(langs.values()),
        "voice_count": len(VOICES),
        "edge_enabled": True,
        "version": VERSION,
    }
