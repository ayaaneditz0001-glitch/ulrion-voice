"""Ulrion Voice — Edge Neural TTS API for Vercel (free Hobby plan, no card).

Serves the 309 Microsoft Edge Neural voices via the open-source edge-tts client.
Kokoro voices remain available in the website's "In-browser AI" engine.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import os
import time
from collections import OrderedDict
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from starlette.exceptions import HTTPException as StarletteHTTPException
from pydantic import BaseModel, Field

VERSION = "1.0.0"
MAX_TEXT_LENGTH = 5000
EDGE_PREFIX = "edge:"
EDGE_TTS_TIMEOUT = max(5.0, float(os.getenv("EDGE_TTS_TIMEOUT", "45")))
API_KEY = os.getenv("API_KEY", "").strip()
CACHE_SIZE = 16
STARTED_AT = time.time()

_VOICES_PATH = Path(__file__).with_name("voices.json")
with _VOICES_PATH.open(encoding="utf-8") as _f:
    VOICES: list[dict[str, Any]] = json.load(_f)
VOICE_IDS = {v["id"] for v in VOICES}
VOICE_MAP = {v["id"]: v for v in VOICES}
CACHE: "OrderedDict[str, bytes]" = OrderedDict()

app = FastAPI(title="Ulrion Voice TTS API", version=VERSION)


@app.exception_handler(StarletteHTTPException)
async def _http_error(request: Request, exc: StarletteHTTPException) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "detail": exc.detail,
            "debug_path": request.url.path,
            "debug_root_path": request.scope.get("root_path", ""),
            "debug_headers": {
                k: v for k, v in request.headers.items()
                if k.lower().startswith("x-") or k.lower() in ("host", "referer")
            },
        },
    )


ALLOWED_ORIGINS = [
    o.strip() for o in os.getenv("ALLOWED_ORIGINS", "*").split(",") if o.strip()
]
EXPOSE_HEADERS = "X-Duration-Seconds,X-Voice,X-Audio-Format,X-Generation-Time,X-Cached"
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
    expose_headers=[h.strip() for h in EXPOSE_HEADERS.split(",")],
)


class TTSRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=MAX_TEXT_LENGTH)
    voice: str = Field("edge:en-US-AvaNeural", max_length=80)
    speed: float = Field(1.0, ge=0.5, le=2.0)
    lang: str | None = Field(None, max_length=10)


def _check_api_key(request: Request) -> None:
    if not API_KEY:
        return
    supplied = request.headers.get("x-api-key", "").strip()
    auth = request.headers.get("authorization", "")
    if auth.lower().startswith("bearer "):
        supplied = auth[7:].strip()
    if supplied != API_KEY:
        raise HTTPException(status_code=401, detail="Invalid or missing API key.")


def _edge_rate(speed: float) -> str:
    pct = max(-50, min(100, int(round((speed - 1.0) * 100))))
    return f"{pct:+d}%"


async def _synthesize_edge(text: str, short_name: str, speed: float) -> bytes:
    try:
        import edge_tts
    except ImportError as exc:  # pragma: no cover
        raise RuntimeError("edge-tts is not installed on this server.") from exc

    communicate = edge_tts.Communicate(text, short_name, rate=_edge_rate(speed))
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


def _service_info() -> dict[str, Any]:
    return {
        "name": "Ulrion Voice TTS API",
        "version": VERSION,
        "status": "ready",
        "docs": "/docs",
        "endpoints": {
            "health": "GET /health",
            "voices": "GET /api/voices",
            "speak": 'POST /api/tts  {"text": "...", "voice": "edge:en-US-AvaNeural", "speed": 1.0}',
        },
        "model": f"{len(VOICES)} Microsoft Edge Neural voices (unofficial edge-tts client)",
        "providers": ["Microsoft Edge Neural (edge-tts)"],
    }


@app.get("/")
def root() -> Any:
    return JSONResponse(_service_info())


@app.get("/api/info")
def api_info() -> dict[str, Any]:
    return _service_info()


@app.get("/health")
def health() -> JSONResponse:
    return JSONResponse(
        {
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
    )


@app.get("/api/voices")
def list_voices() -> dict[str, Any]:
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


@app.post("/api/tts")
async def text_to_speech(body: TTSRequest, request: Request) -> Response:
    _check_api_key(request)
    text = body.text.strip()
    if not text:
        raise HTTPException(status_code=422, detail="Text must not be empty.")

    voice = body.voice.strip()
    if voice not in VOICE_IDS:
        raise HTTPException(
            status_code=422,
            detail=f"Unknown voice '{voice}'. Call GET /api/voices to list the available voices.",
        )
    short_name = voice.split(":", 1)[1] if voice.startswith(EDGE_PREFIX) else voice
    speed = round(float(body.speed), 2)

    cache_key = hashlib.sha256(f"{voice}|{speed}|{text}".encode("utf-8")).hexdigest()
    t0 = time.perf_counter()
    if cache_key in CACHE:
        audio_bytes = CACHE[cache_key]
        CACHE.move_to_end(cache_key)
        cached = True
    else:
        try:
            audio_bytes = await _synthesize_edge(text, short_name, speed)
        except Exception as exc:  # noqa: BLE001
            raise HTTPException(status_code=500, detail=f"Synthesis failed: {exc}") from exc
        cached = False
        CACHE[cache_key] = audio_bytes
        CACHE.move_to_end(cache_key)
        while len(CACHE) > CACHE_SIZE:
            CACHE.popitem(last=False)

    elapsed = time.perf_counter() - t0
    headers = {
        "Content-Disposition": 'inline; filename="ulrion-voice-speech.mp3"',
        "Cache-Control": "no-store",
        "X-Voice": voice,
        "X-Audio-Format": "mp3",
        "X-Generation-Time": f"{elapsed:.2f}",
        "X-Cached": "true" if cached else "false",
    }
    return Response(content=audio_bytes, media_type="audio/mpeg", headers=headers)
