"""POST /api/tts — synthesize MP3 speech with an Edge Neural voice."""

from __future__ import annotations

import hashlib
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import Response

from tts_core import (
    CACHE,
    CACHE_SIZE,
    EDGE_PREFIX,
    VOICE_IDS,
    TTSRequest,
    _check_rate_limit,
    add_cors,
    require_user,
    synthesize_edge,
)

app = FastAPI()
add_cors(app)


@app.api_route("/{path:path}", methods=["POST"])
async def text_to_speech(body: TTSRequest, request: Request, path: str = "") -> Response:
    user = await require_user(request)
    _check_rate_limit(user["uid"])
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
            audio_bytes = await synthesize_edge(text, short_name, speed)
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
