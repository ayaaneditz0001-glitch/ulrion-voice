"""Shared helpers for the Vercel Edge Neural TTS functions."""

from __future__ import annotations

import asyncio
import base64
import hashlib
import json
import os
import re
import time
import urllib.error
import urllib.request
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

VERSION = "1.1.0"
MAX_TEXT_LENGTH = 5000
EDGE_PREFIX = "edge:"
EDGE_TTS_TIMEOUT = max(5.0, float(os.getenv("EDGE_TTS_TIMEOUT", "45")))
API_KEY = os.getenv("API_KEY", "").strip()
CACHE_SIZE = 16
STARTED_AT = time.time()

# Firebase config (the web API key is public by design and already ships in the
# site's config.js; it is only used here to validate ID tokens with Google).
DEFAULT_FIREBASE_API_KEY = "AIzaSyDEEKuszfzr1CTk9OzszzhtIO8kWYqQujw"
FIREBASE_API_KEY = os.getenv("FIREBASE_API_KEY", "").strip() or DEFAULT_FIREBASE_API_KEY
REQUIRE_FIREBASE_AUTH = os.getenv("REQUIRE_FIREBASE_AUTH", "1").strip().lower() not in (
    "0", "false", "no", "off",
)
ALLOWED_UIDS = {x.strip() for x in os.getenv("ALLOWED_UIDS", "").split(",") if x.strip()}
ALLOWED_EMAILS = {
    x.strip().lower() for x in os.getenv("ALLOWED_EMAILS", "").split(",") if x.strip()
}
RATE_LIMIT_PER_MINUTE = max(0, int(os.getenv("RATE_LIMIT_PER_MINUTE", "30")))

VOICE_IDS = {v["id"] for v in VOICES}
CACHE: "OrderedDict[str, bytes]" = OrderedDict()

# Only the Ulrion Voice site (and local dev servers) may call the API from a browser.
DEFAULT_ALLOWED_ORIGINS = "https://ayaaneditz0001-glitch.github.io"
ALLOWED_ORIGINS = [
    o.strip().rstrip("/")
    for o in os.getenv("ALLOWED_ORIGINS", DEFAULT_ALLOWED_ORIGINS).split(",")
    if o.strip()
]
LOCAL_ORIGIN_RE = re.compile(r"^http://(localhost|127\.0\.0\.1)(:\d+)?$")
EXPOSE_HEADERS = "X-Duration-Seconds,X-Voice,X-Audio-Format,X-Generation-Time,X-Cached"

_TOKEN_CACHE: "OrderedDict[str, tuple[str, float, str]]" = OrderedDict()
_TOKEN_CACHE_MAX = 128
_RATE_BUCKETS: dict[str, list[float]] = {}


class TTSRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=MAX_TEXT_LENGTH)
    voice: str = Field("edge:en-US-AvaNeural", max_length=80)
    speed: float = Field(1.0, ge=0.5, le=2.0)
    lang: str | None = Field(None, max_length=10)


def add_cors(app: Any) -> None:
    wildcard = "*" in ALLOWED_ORIGINS
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"] if wildcard else ALLOWED_ORIGINS,
        allow_origin_regex=None if wildcard else LOCAL_ORIGIN_RE.pattern,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["*"],
        expose_headers=[h.strip() for h in EXPOSE_HEADERS.split(",")],
    )


def check_origin(request: Request) -> None:
    origin = (request.headers.get("origin") or "").strip().rstrip("/")
    if not origin or "*" in ALLOWED_ORIGINS:
        return
    if origin in ALLOWED_ORIGINS or LOCAL_ORIGIN_RE.match(origin):
        return
    raise HTTPException(status_code=403, detail="This origin is not allowed to use the cloud server.")


def check_api_key(request: Request) -> None:
    if not API_KEY:
        return
    supplied = request.headers.get("x-api-key", "").strip()
    auth = request.headers.get("authorization", "")
    if auth.lower().startswith("bearer "):
        supplied = auth[7:].strip()
    if supplied != API_KEY:
        raise HTTPException(status_code=401, detail="Invalid or missing API key.")


def _decode_jwt_payload(token: str) -> dict[str, Any] | None:
    try:
        seg = token.split(".")[1]
        seg += "=" * (-len(seg) % 4)
        payload = json.loads(base64.urlsafe_b64decode(seg.encode("ascii")).decode("utf-8"))
        return payload if isinstance(payload, dict) else None
    except Exception:
        return None


def _firebase_lookup(token: str) -> dict[str, str]:
    """Validate a Firebase ID token with Google Identity Toolkit."""
    url = f"https://identitytoolkit.googleapis.com/v1/accounts:lookup?key={FIREBASE_API_KEY}"
    data = json.dumps({"idToken": token}).encode("utf-8")
    req = urllib.request.Request(
        url, data=data, headers={"Content-Type": "application/json"}, method="POST"
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        raise HTTPException(
            status_code=401,
            detail="Please sign in to use the cloud server (your session may have expired).",
        ) from exc
    except Exception as exc:  # network / timeout / bad JSON
        raise HTTPException(
            status_code=401,
            detail="Could not verify your sign-in right now. Please sign in again.",
        ) from exc
    users = payload.get("users") or []
    if not users:
        raise HTTPException(
            status_code=401,
            detail="Please sign in to use the cloud server (your session may have expired).",
        )
    user = users[0]
    return {"uid": str(user.get("localId") or ""), "email": str(user.get("email") or "")}


def _check_user_allowed(user: dict[str, str]) -> None:
    uid = user.get("uid", "")
    email = (user.get("email") or "").lower()
    if ALLOWED_UIDS and uid not in ALLOWED_UIDS:
        raise HTTPException(status_code=403, detail="This account is not allowed to use the cloud server.")
    if ALLOWED_EMAILS and email not in ALLOWED_EMAILS:
        raise HTTPException(status_code=403, detail="This account is not allowed to use the cloud server.")


def _check_rate_limit(uid: str) -> None:
    if RATE_LIMIT_PER_MINUTE <= 0:
        return
    now = time.time()
    cutoff = now - 60.0
    hits = [t for t in _RATE_BUCKETS.get(uid, []) if t > cutoff]
    if len(hits) >= RATE_LIMIT_PER_MINUTE:
        raise HTTPException(status_code=429, detail="Too many requests. Please wait a moment and try again.")
    hits.append(now)
    _RATE_BUCKETS[uid] = hits
    if len(_RATE_BUCKETS) > 512:
        for key in list(_RATE_BUCKETS):
            if key != uid and not any(t > cutoff for t in _RATE_BUCKETS[key]):
                _RATE_BUCKETS.pop(key, None)
        while len(_RATE_BUCKETS) > 512:
            _RATE_BUCKETS.pop(next(iter(_RATE_BUCKETS)), None)


async def require_user(request: Request) -> dict[str, str]:
    """Gate the API: allowed origin + valid Firebase ID token (or legacy API key)."""
    check_origin(request)
    if not REQUIRE_FIREBASE_AUTH:
        return {"uid": "anonymous", "email": ""}
    if API_KEY:
        check_api_key(request)
        return {"uid": "api-key", "email": ""}
    auth = request.headers.get("authorization", "")
    if not auth.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Please sign in to use the cloud server.")
    token = auth[7:].strip()
    if not token:
        raise HTTPException(status_code=401, detail="Please sign in to use the cloud server.")
    payload = _decode_jwt_payload(token)
    now = time.time()
    exp = float((payload or {}).get("exp") or 0)
    if exp <= now:
        raise HTTPException(
            status_code=401,
            detail="Please sign in to use the cloud server (your session may have expired).",
        )
    digest = hashlib.sha256(token.encode("utf-8")).hexdigest()
    cached = _TOKEN_CACHE.get(digest)
    if cached and cached[1] > now:
        uid, _, email = cached
        _TOKEN_CACHE.move_to_end(digest)
        user = {"uid": uid, "email": email}
    else:
        user = await asyncio.to_thread(_firebase_lookup, token)
        ttl = min(exp, now + 300.0)
        _TOKEN_CACHE[digest] = (user["uid"], ttl, user["email"])
        _TOKEN_CACHE.move_to_end(digest)
        while len(_TOKEN_CACHE) > _TOKEN_CACHE_MAX:
            _TOKEN_CACHE.popitem(last=False)
    _check_user_allowed(user)
    return user


def edge_rate(speed: float) -> str:
    pct = max(-50, min(100, int(round((speed - 1.0) * 100))))
    return f"{pct:+d}%"


async def _edge_once(text: str, short_name: str, speed: float, timeout: float) -> bytes:
    import edge_tts

    communicate = edge_tts.Communicate(text, short_name, rate=edge_rate(speed))
    chunks: list[bytes] = []

    async def _collect() -> None:
        async for chunk in communicate.stream():
            if chunk.get("type") == "audio" and chunk.get("data"):
                chunks.append(chunk["data"])

    try:
        await asyncio.wait_for(_collect(), timeout=timeout)
    except asyncio.TimeoutError as exc:
        raise RuntimeError("timed out waiting for Microsoft's voice service") from exc
    data = b"".join(chunks)
    if not data:
        raise RuntimeError("Microsoft's voice service returned no audio")
    return data


async def synthesize_edge(text: str, short_name: str, speed: float) -> bytes:
    try:
        import edge_tts  # noqa: F401
    except ImportError as exc:  # pragma: no cover
        raise RuntimeError("edge-tts is not installed on this server.") from exc

    # Microsoft's unofficial Edge read-aloud endpoint occasionally drops the
    # connection or stalls. Retry a couple of times with a short per-attempt
    # timeout so a single hang never eats the whole 60s function budget.
    if len(text) > 1500:
        attempts, timeout = 2, 24.0
    else:
        attempts, timeout = 4, 12.0
    last_error = "unknown error"
    for attempt in range(attempts):
        try:
            return await _edge_once(text, short_name, speed, timeout)
        except Exception as exc:  # noqa: BLE001
            last_error = str(exc) or exc.__class__.__name__
            if attempt < attempts - 1:
                await asyncio.sleep(0.4 + attempt * 0.5)
    raise RuntimeError(
        f"Microsoft's voice service failed after {attempts} attempts ({last_error}). "
        "Please try again in a moment or pick another voice."
    )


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
        "auth_required": bool(REQUIRE_FIREBASE_AUTH or API_KEY),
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
