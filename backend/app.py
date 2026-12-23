"""
Vocalis TTS backend
===================
A small, free, open-source text-to-speech API powered by Kokoro-82M.

    pip install -r requirements.txt
    python app.py            # -> http://localhost:7860

Endpoints
---------
GET  /               Vocalis website when ../docs exists, else API info
GET  /api/info       Service info (always JSON)
GET  /health         Readiness probe (used by the website to detect the server)
GET  /api/voices     Available voices + languages
POST /api/tts        {"text": "...", "voice": "af_heart", "speed": 1.0} -> audio/wav

Environment variables
---------------------
PORT                 Port to listen on (default: 7860)
HOST                 Interface to bind (default: 0.0.0.0)
MODEL_DIR            Where model files live (default: ./models)
MODEL_FILE           Model filename (default: kokoro-v1.0.int8.onnx)
VOICES_FILE          Voices filename (default: voices-v1.0.bin)
MAX_TEXT_LENGTH      Characters allowed per request (default: 5000)
API_KEY              Optional shared secret; when set, clients must send
                     "Authorization: Bearer <key>" or "X-API-Key: <key>"
ALLOWED_ORIGINS      Comma separated list of allowed CORS origins (default: *)
MAX_CONCURRENCY      Parallel synthesis workers (default: 1, best for CPU)
CACHE_SIZE           Number of recent generations kept in memory (default: 16)
STATIC_DIR           Optional folder with a static frontend to serve at /
"""
from __future__ import annotations

import asyncio
import hashlib
import io
import logging
import os
import threading
import time
import urllib.request
import wave
from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Optional

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from pydantic import BaseModel, Field

# --------------------------------------------------------------------------- #
# Configuration
# --------------------------------------------------------------------------- #
VERSION = "1.0.0"
BASE_DIR = Path(__file__).resolve().parent

MODEL_DIR = Path(os.getenv("MODEL_DIR", str(BASE_DIR / "models")))
STATIC_DIR = Path(os.getenv("STATIC_DIR", str(BASE_DIR.parent / "docs"))).resolve()
MODEL_FILE = os.getenv("MODEL_FILE", "kokoro-v1.0.int8.onnx")
VOICES_FILE = os.getenv("VOICES_FILE", "voices-v1.0.bin")
RELEASE_BASE = os.getenv(
    "MODEL_RELEASE_BASE",
    "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.1",
)

MAX_TEXT_LENGTH = int(os.getenv("MAX_TEXT_LENGTH", "5000"))
API_KEY = os.getenv("API_KEY", "").strip()
ALLOWED_ORIGINS = [
    o.strip() for o in os.getenv("ALLOWED_ORIGINS", "*").split(",") if o.strip()
]
MAX_CONCURRENCY = max(1, int(os.getenv("MAX_CONCURRENCY", "1")))
CACHE_SIZE = max(0, int(os.getenv("CACHE_SIZE", "16")))
EXPOSE_HEADERS = "X-Duration-Seconds, X-Generation-Time, X-Voice, X-Cached, Retry-After"

logging.basicConfig(
    level=os.getenv("LOG_LEVEL", "INFO").upper(),
    format="%(asctime)s  %(levelname)-7s %(name)s: %(message)s",
)
log = logging.getLogger("vocalis")

# --------------------------------------------------------------------------- #
# Voice catalogue (Kokoro v1.0 voices that the built-in espeak-ng phonemizer
# handles well).  Prefix letters: a=US English, b=UK English, e=Spanish,
# f=French, h=Hindi, i=Italian, p=Brazilian Portuguese.
# --------------------------------------------------------------------------- #
LANGUAGES: list[dict[str, str]] = [
    {"code": "en-us", "name": "English (US)", "flag": "🇺🇸", "prefix": "a"},
    {"code": "en-gb", "name": "English (UK)", "flag": "🇬🇧", "prefix": "b"},
    {"code": "es", "name": "Spanish", "flag": "🇪🇸", "prefix": "e"},
    {"code": "fr-fr", "name": "French", "flag": "🇫🇷", "prefix": "f"},
    {"code": "hi", "name": "Hindi", "flag": "🇮🇳", "prefix": "h"},
    {"code": "it", "name": "Italian", "flag": "🇮🇹", "prefix": "i"},
    {"code": "pt-br", "name": "Portuguese (BR)", "flag": "🇧🇷", "prefix": "p"},
]
LANG_BY_PREFIX = {lang["prefix"]: lang for lang in LANGUAGES}
# Voices rated A / A- in the Kokoro model card — surfaced as "Top rated".
TOP_VOICES = {"af_heart", "af_bella", "bf_emma", "af_nicole"}
# Friendlier display names for a few voices (id -> label).
VOICE_LABELS = {
    "af_heart": "Heart",
    "af_bella": "Bella",
    "bf_emma": "Emma",
}


def build_voice_catalogue(available: list[str]) -> list[dict[str, Any]]:
    """Turn the model's raw voice ids into rich metadata for the frontend."""
    catalogue: list[dict[str, Any]] = []
    for lang in LANGUAGES:
        prefix = lang["prefix"]
        ids = sorted(v for v in available if len(v) > 2 and v[0] == prefix and v[1] in "fm")
        # Female voices first, then male, alphabetical inside each group.
        ids.sort(key=lambda v: (v[1] != "f", v))
        for vid in ids:
            raw_name = vid.split("_", 1)[1] if "_" in vid else vid
            catalogue.append(
                {
                    "id": vid,
                    "name": VOICE_LABELS.get(vid, raw_name.title()),
                    "gender": "female" if vid[1] == "f" else "male",
                    "language": lang["code"],
                    "language_name": lang["name"],
                    "flag": lang["flag"],
                    "top": vid in TOP_VOICES,
                }
            )
    return catalogue


# --------------------------------------------------------------------------- #
# Runtime state
# --------------------------------------------------------------------------- #
state: dict[str, Any] = {
    "status": "loading",  # loading | ready | error
    "error": None,
    "kokoro": None,
    "loaded_at": None,
    "load_seconds": None,
    "started_at": time.time(),
    "model_file": MODEL_FILE,
}
voices: list[dict[str, Any]] = []
voice_ids: set[str] = set()
executor = ThreadPoolExecutor(max_workers=MAX_CONCURRENCY, thread_name_prefix="tts")
cache: "OrderedDict[str, tuple[bytes, float]]" = OrderedDict()
state_lock = threading.Lock()


# --------------------------------------------------------------------------- #
# Model acquisition & loading (runs in a background thread)
# --------------------------------------------------------------------------- #
def _download(url: str, dest: Path) -> None:
    """Stream a file to disk, showing progress in the logs."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".part")
    log.info("Downloading %s -> %s", url, dest)
    req = urllib.request.Request(url, headers={"User-Agent": f"vocalis-tts/{VERSION}"})
    with urllib.request.urlopen(req, timeout=120) as resp:  # noqa: S310
        total = int(resp.headers.get("Content-Length") or 0)
        done = 0
        last_pct = -10
        with open(tmp, "wb") as fh:
            while True:
                chunk = resp.read(1024 * 512)
                if not chunk:
                    break
                fh.write(chunk)
                done += len(chunk)
                if total:
                    pct = int(done * 100 / total)
                    if pct >= last_pct + 10:
                        last_pct = pct
                        log.info("  %s: %d%% (%d / %d MB)", dest.name, pct, done // 2**20, total // 2**20)
    tmp.replace(dest)
    log.info("Saved %s (%.1f MB)", dest.name, dest.stat().st_size / 2**20)


def _ensure_file(name: str) -> Path:
    path = MODEL_DIR / name
    if not path.exists() or path.stat().st_size < 1024:
        _download(f"{RELEASE_BASE}/{name}", path)
    return path


def _load_model() -> None:
    t0 = time.time()
    try:
        from kokoro_onnx import Kokoro

        model_path = _ensure_file(MODEL_FILE)
        voices_path = _ensure_file(VOICES_FILE)
        log.info("Loading Kokoro model (%s)…", MODEL_FILE)
        kokoro = Kokoro(str(model_path), str(voices_path))
        available = list(kokoro.get_voices())
        catalogue = build_voice_catalogue(available)
        if not catalogue:
            raise RuntimeError("The voices file did not contain any supported voices.")

        with state_lock:
            state["kokoro"] = kokoro
            voices[:] = catalogue
            voice_ids.clear()
            voice_ids.update(v["id"] for v in catalogue)
            state["status"] = "ready"
            state["loaded_at"] = time.time()
            state["load_seconds"] = round(time.time() - t0, 2)
        log.info(
            "Model ready in %.1fs — %d voices across %d languages",
            state["load_seconds"],
            len(catalogue),
            len(LANGUAGES),
        )
    except Exception as exc:  # noqa: BLE001
        log.exception("Failed to load the Kokoro model")
        with state_lock:
            state["status"] = "error"
            state["error"] = f"{type(exc).__name__}: {exc}"


@asynccontextmanager
async def lifespan(_: FastAPI):
    threading.Thread(target=_load_model, name="model-loader", daemon=True).start()
    yield
    executor.shutdown(wait=False, cancel_futures=True)


# --------------------------------------------------------------------------- #
# FastAPI app
# --------------------------------------------------------------------------- #
app = FastAPI(
    title="Vocalis TTS API",
    description="Free, unlimited text-to-speech powered by the open-source Kokoro-82M model.",
    version=VERSION,
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
    expose_headers=[h.strip() for h in EXPOSE_HEADERS.split(",")],
)


class TTSRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=MAX_TEXT_LENGTH)
    voice: str = Field("af_heart", max_length=40)
    speed: float = Field(1.0, ge=0.5, le=2.0)
    lang: Optional[str] = Field(None, max_length=10, description="Optional language override")


def _check_api_key(request: Request) -> None:
    if not API_KEY:
        return
    supplied = request.headers.get("x-api-key", "").strip()
    auth = request.headers.get("authorization", "")
    if auth.lower().startswith("bearer "):
        supplied = auth[7:].strip()
    if supplied != API_KEY:
        raise HTTPException(
            status_code=401,
            detail="Invalid or missing API key. Send it as 'X-API-Key' or 'Authorization: Bearer <key>'.",
        )


def _require_model() -> Any:
    with state_lock:
        if state["status"] == "ready":
            return state["kokoro"]
        status = state["status"]
        error = state["error"]
    if status == "error":
        raise HTTPException(status_code=503, detail=f"Model failed to load: {error}")
    raise HTTPException(
        status_code=503,
        detail="The voice model is still loading. Please retry in a few seconds.",
        headers={"Retry-After": "3"},
    )


def _synthesize(kokoro: Any, text: str, voice: str, speed: float, lang: str) -> tuple[bytes, float]:
    """Blocking synthesis — runs in the worker pool."""
    import numpy as np

    samples, sample_rate = kokoro.create(text, voice=voice, speed=speed, lang=lang)
    arr = np.asarray(samples, dtype=np.float32).reshape(-1)
    duration = float(len(arr)) / float(sample_rate)

    # Gentle peak normalisation keeps quiet voices audible without clipping.
    peak = float(np.max(np.abs(arr))) if arr.size else 0.0
    if peak > 1e-4:
        arr = arr * (0.97 / peak)
    pcm = np.clip(arr, -1.0, 1.0)
    pcm16 = (pcm * 32767.0).astype("<i2")

    buf = io.BytesIO()
    with wave.open(buf, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(int(sample_rate))
        wav.writeframes(pcm16.tobytes())
    return buf.getvalue(), duration


def _service_info() -> dict[str, Any]:
    return {
        "name": "Vocalis TTS API",
        "version": VERSION,
        "status": state["status"],
        "docs": "/docs",
        "endpoints": {
            "health": "GET /health",
            "voices": "GET /api/voices",
            "speak": "POST /api/tts  {\"text\": \"...\", \"voice\": \"af_heart\", \"speed\": 1.0}",
        },
        "model": "Kokoro-82M (Apache-2.0)",
    }


@app.get("/")
def root() -> Any:
    """Serve the Vocalis website when ../docs is present, else API info."""
    index = STATIC_DIR / "index.html"
    if index.is_file():
        return FileResponse(index)
    return JSONResponse(_service_info())


@app.get("/api/info")
def api_info() -> dict[str, Any]:
    return _service_info()


@app.get("/health")
def health() -> JSONResponse:
    with state_lock:
        payload = {
            "status": state["status"],
            "ready": state["status"] == "ready",
            "version": VERSION,
            "model": state["model_file"],
            "model_name": "Kokoro-82M",
            "uptime_seconds": round(time.time() - state["started_at"], 1),
            "load_seconds": state["load_seconds"],
            "max_text_length": MAX_TEXT_LENGTH,
            "voice_count": len(voices),
            "auth_required": bool(API_KEY),
        }
        if state["error"]:
            payload["error"] = state["error"]
    code = 200 if payload["ready"] else (500 if payload["status"] == "error" else 503)
    response = JSONResponse(payload, status_code=code)
    if payload["status"] == "loading":
        response.headers["Retry-After"] = "3"
    return response


@app.get("/api/voices")
def list_voices() -> dict[str, Any]:
    langs = [
        {
            "code": lang["code"],
            "name": lang["name"],
            "flag": lang["flag"],
            "count": sum(1 for v in voices if v["language"] == lang["code"]),
        }
        for lang in LANGUAGES
    ]
    return {"voices": voices, "languages": [l for l in langs if l["count"] > 0], "version": VERSION}


@app.post("/api/tts")
async def text_to_speech(body: TTSRequest, request: Request) -> Response:
    _check_api_key(request)
    kokoro = _require_model()

    text = body.text.strip()
    if not text:
        raise HTTPException(status_code=422, detail="Text must not be empty.")

    voice = body.voice.strip()
    if voice not in voice_ids:
        raise HTTPException(
            status_code=422,
            detail=f"Unknown voice '{voice}'. Call GET /api/voices to list the available voices.",
        )

    lang = (body.lang or voice_prefix_lang(voice)).strip().lower()
    valid_langs = {lang_["code"] for lang_ in LANGUAGES}
    if lang not in valid_langs:
        raise HTTPException(
            status_code=422,
            detail=f"Unsupported language '{lang}'. Supported: {', '.join(sorted(valid_langs))}",
        )

    speed = round(float(body.speed), 2)
    cache_key = hashlib.sha256(f"{voice}|{lang}|{speed}|{text}".encode("utf-8")).hexdigest()

    t0 = time.perf_counter()
    if CACHE_SIZE and cache_key in cache:
        wav_bytes, duration = cache[cache_key]
        cache.move_to_end(cache_key)
        cached = True
    else:
        loop = asyncio.get_running_loop()
        try:
            wav_bytes, duration = await loop.run_in_executor(
                executor, _synthesize, kokoro, text, voice, speed, lang
            )
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        except Exception as exc:  # noqa: BLE001
            log.exception("Synthesis failed")
            raise HTTPException(status_code=500, detail=f"Synthesis failed: {exc}") from exc
        cached = False
        if CACHE_SIZE:
            cache[cache_key] = (wav_bytes, duration)
            cache.move_to_end(cache_key)
            while len(cache) > CACHE_SIZE:
                cache.popitem(last=False)

    elapsed = time.perf_counter() - t0
    log.info(
        "tts voice=%s lang=%s speed=%.2f chars=%d -> %.2fs audio in %.2fs%s",
        voice,
        lang,
        speed,
        len(text),
        duration,
        elapsed,
        " (cached)" if cached else "",
    )

    return Response(
        content=wav_bytes,
        media_type="audio/wav",
        headers={
            "Content-Disposition": 'inline; filename="vocalis-speech.wav"',
            "Cache-Control": "no-store",
            "X-Voice": voice,
            "X-Duration-Seconds": f"{duration:.2f}",
            "X-Generation-Time": f"{elapsed:.2f}",
            "X-Cached": "true" if cached else "false",
        },
    )


def voice_prefix_lang(voice: str) -> str:
    lang = LANG_BY_PREFIX.get(voice[:1])
    return lang["code"] if lang else "en-us"


# --------------------------------------------------------------------------- #
# Optional: serve the static website from the same server
# --------------------------------------------------------------------------- #
def _maybe_mount_static() -> None:
    if STATIC_DIR.is_dir() and (STATIC_DIR / "index.html").is_file():
        from fastapi.staticfiles import StaticFiles

        app.mount("/", StaticFiles(directory=str(STATIC_DIR), html=True), name="site")
        log.info("Serving static website from %s", STATIC_DIR)


_maybe_mount_static()


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        app,
        host=os.getenv("HOST", "0.0.0.0"),
        port=int(os.getenv("PORT", "7860")),
        log_level=os.getenv("LOG_LEVEL", "info").lower(),
    )
