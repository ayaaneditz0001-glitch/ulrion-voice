"""
Ulrion Voice TTS backend
===================
A small, free, open-source text-to-speech API powered by Kokoro-82M.

    pip install -r requirements.txt
    python app.py            # -> http://localhost:7860

Endpoints
---------
GET  /               Ulrion Voice website when ../docs exists, else API info
GET  /api/info       Service info (always JSON)
GET  /health         Readiness probe (used by the website to detect the server)
GET  /api/voices     Available voices + languages
POST /api/tts        {"text": "...", "voice": "af_heart", "speed": 1.0} -> audio/wav (or audio/mpeg for Edge voices)

Voices
------
* Kokoro-82M voices (41, Apache-2.0) are synthesized locally by this server.
* When EDGE_TTS_ENABLED is on (default), ~300 Microsoft Edge Neural voices
  ("edge:en-US-AvaNeural", ...) are also listed and synthesized through the
  unofficial edge-tts client. Set EDGE_TTS_ENABLED=0 to serve Kokoro only.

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
EDGE_TTS_ENABLED     Add Microsoft Edge Neural voices via edge-tts (default: 1)
EDGE_TTS_TIMEOUT     Seconds to wait for an Edge voice (default: 45)
STATIC_DIR           Optional folder with a static frontend to serve at /
"""
from __future__ import annotations

import asyncio
import hashlib
import io
import logging
import os
import re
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
EDGE_TTS_ENABLED = os.getenv("EDGE_TTS_ENABLED", "1").strip().lower() not in {"0", "false", "no", "off"}
EDGE_TTS_TIMEOUT = max(5.0, float(os.getenv("EDGE_TTS_TIMEOUT", "45")))
EXPOSE_HEADERS = "X-Duration-Seconds, X-Generation-Time, X-Voice, X-Cached, X-Audio-Format, Retry-After"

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
                    "kind": "kokoro",
                    "provider": "Kokoro",
                }
            )
    return catalogue


# --------------------------------------------------------------------------- #
# Optional: Microsoft Edge Neural voices (via the open-source edge-tts client)
# --------------------------------------------------------------------------- #
EDGE_PREFIX = "edge:"
# A curated set of the most natural / multilingual "Neural" voices per language.
EDGE_TOP_VOICES = {
    "en-US-AvaMultilingualNeural", "en-US-AndrewMultilingualNeural",
    "en-US-EmmaMultilingualNeural", "en-US-BrianMultilingualNeural",
    "en-US-AvaNeural", "en-US-AndrewNeural", "en-US-EmmaNeural", "en-US-BrianNeural",
    "en-US-AriaNeural", "en-US-GuyNeural", "en-US-JennyNeural",
    "en-GB-HollieNeural", "en-GB-OliverNeural",
    "en-AU-WilliamMultilingualNeural", "en-AU-NatashaNeural",
    "en-IN-NeerjaExpressiveNeural", "en-IN-PrabhatNeural",
    "en-CA-ClaraNeural", "en-CA-LiamNeural",
    "es-ES-XimenaNeural", "es-ES-ElviraNeural", "es-ES-AlvaroNeural",
    "es-MX-DaliaNeural", "es-MX-JorgeNeural",
    "fr-FR-YvetteNeural", "fr-FR-YvesNeural", "fr-CA-SylvieNeural", "fr-CA-AntoineNeural",
    "de-DE-TanjaNeural", "de-DE-ChristophNeural",
    "it-IT-IsabellaNeural", "it-IT-DiegoNeural",
    "pt-BR-FranciscaNeural", "pt-BR-AntonioNeural", "pt-PT-RaquelNeural", "pt-PT-DuarteNeural",
    "hi-IN-SwaraNeural", "hi-IN-MadhurNeural",
    "zh-CN-XiaoxiaoNeural", "zh-CN-XiaoyiNeural", "zh-CN-YunxiNeural",
    "zh-CN-YunjianNeural", "zh-CN-YunyangNeural",
    "zh-HK-HiuMaanNeural", "zh-TW-HsiaoChenNeural",
    "ja-JP-NanamiNeural", "ja-JP-KeitaNeural",
    "ko-KR-SunHiNeural", "ko-KR-InJoonNeural", "ko-KR-HyunsuMultilingualNeural",
    "ar-SA-ZariyahNeural", "ar-SA-HamedNeural", "ar-EG-SalmaNeural",
    "ru-RU-SvetlanaNeural", "ru-RU-DmitryNeural",
    "tr-TR-EmelNeural", "tr-TR-AhmetNeural",
    "nl-NL-FennaNeural", "nl-NL-MaartenNeural",
    "pl-PL-ZofiaNeural", "pl-PL-MarekNeural",
    "id-ID-GadisNeural", "id-ID-ArdiNeural",
    "vi-VN-HoaiMyNeural", "vi-VN-NamMinhNeural",
    "th-TH-PremwadeeNeural", "th-TH-NiwatNeural",
    "uk-UA-PolinaNeural", "uk-UA-OstapNeural",
    "sv-SE-SofieNeural", "sv-SE-MattiasNeural",
}
EDGE_LANG_NAMES = {
    "af": "Afrikaans", "am": "Amharic", "ar": "Arabic", "az": "Azerbaijani",
    "bg": "Bulgarian", "bn": "Bengali", "bs": "Bosnian", "ca": "Catalan",
    "cs": "Czech", "cy": "Welsh", "da": "Danish", "de": "German",
    "el": "Greek", "en": "English", "es": "Spanish", "et": "Estonian",
    "fa": "Persian", "fi": "Finnish", "fil": "Filipino", "fr": "French",
    "ga": "Irish", "gl": "Galician", "gu": "Gujarati", "he": "Hebrew",
    "hi": "Hindi", "hr": "Croatian", "hu": "Hungarian", "id": "Indonesian",
    "is": "Icelandic", "it": "Italian", "iu": "Inuktitut", "ja": "Japanese",
    "jv": "Javanese", "ka": "Georgian", "kk": "Kazakh", "km": "Khmer",
    "kn": "Kannada", "ko": "Korean", "lo": "Lao", "lt": "Lithuanian",
    "lv": "Latvian", "mk": "Macedonian", "ml": "Malayalam", "mn": "Mongolian",
    "mr": "Marathi", "ms": "Malay", "mt": "Maltese", "my": "Burmese",
    "nb": "Norwegian", "ne": "Nepali", "nl": "Dutch", "pl": "Polish",
    "ps": "Pashto", "pt": "Portuguese", "ro": "Romanian", "ru": "Russian",
    "si": "Sinhala", "sk": "Slovak", "sl": "Slovenian", "so": "Somali",
    "sq": "Albanian", "sr": "Serbian", "su": "Sundanese", "sv": "Swedish",
    "sw": "Swahili", "ta": "Tamil", "te": "Telugu", "th": "Thai",
    "tr": "Turkish", "uk": "Ukrainian", "ur": "Urdu", "uz": "Uzbek",
    "vi": "Vietnamese", "zh": "Chinese", "zu": "Zulu",
}
EDGE_LANG_FLAGS = {
    "af": "🇿🇦", "am": "🇪🇹", "ar": "🇸🇦", "az": "🇦🇿", "bg": "🇧🇬", "bn": "🇧🇩",
    "bs": "🇧🇦", "ca": "🇪🇸", "cs": "🇨🇿", "cy": "🇬🇧", "da": "🇩🇰", "de": "🇩🇪",
    "el": "🇬🇷", "en": "🌐", "es": "🌐", "et": "🇪🇪", "fa": "🇮🇷", "fi": "🇫🇮",
    "fil": "🇵🇭", "fr": "🌐", "ga": "🇮🇪", "gl": "🇪🇸", "gu": "🇮🇳", "he": "🇮🇱",
    "hi": "🇮🇳", "hr": "🇭🇷", "hu": "🇭🇺", "id": "🇮🇩", "is": "🇮🇸", "it": "🇮🇹",
    "iu": "🇨🇦", "ja": "🇯🇵", "jv": "🇮🇩", "ka": "🇬🇪", "kk": "🇰🇿", "km": "🇰🇭",
    "kn": "🇮🇳", "ko": "🇰🇷", "lo": "🇱🇦", "lt": "🇱🇹", "lv": "🇱🇻", "mk": "🇲🇰",
    "ml": "🇮🇳", "mn": "🇲🇳", "mr": "🇮🇳", "ms": "🇲🇾", "mt": "🇲🇹", "my": "🇲🇲",
    "nb": "🇳🇴", "ne": "🇳🇵", "nl": "🇳🇱", "pl": "🇵🇱", "ps": "🇦🇫", "pt": "🌐",
    "ro": "🇷🇴", "ru": "🇷🇺", "si": "🇱🇰", "sk": "🇸🇰", "sl": "🇸🇮", "so": "🇸🇴",
    "sq": "🇦🇱", "sr": "🇷🇸", "su": "🇮🇩", "sv": "🇸🇪", "sw": "🇰🇪", "ta": "🇮🇳",
    "te": "🇮🇳", "th": "🇹🇭", "tr": "🇹🇷", "uk": "🇺🇦", "ur": "🇵🇰", "uz": "🇺🇿",
    "vi": "🇻🇳", "zh": "🇨🇳", "zu": "🇿🇦",
}


def _region_flag(region: str) -> str:
    if len(region) == 2 and region.isalpha():
        return "".join(chr(0x1F1E6 + ord(ch) - 65) for ch in region.upper())
    return ""


def _edge_locale_parts(locale: str) -> tuple[str, str, str]:
    """Split an Edge locale such as en-US, zh-CN-liaoning or iu-Cans-CA."""
    parts = locale.split("-")
    lang = parts[0].lower()
    region, variant = "", ""
    if len(parts) >= 2:
        if len(parts[1]) == 4 and parts[1].isalpha():  # script subtag
            variant = parts[1]
            region = parts[2] if len(parts) >= 3 else ""
        else:
            region = parts[1]
            if len(parts) >= 3:
                variant = parts[2]
    return lang, region.upper(), variant


def build_edge_catalogue(raw: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Turn edge_tts.list_voices() output into Ulrion Voice voice metadata."""
    catalogue: list[dict[str, Any]] = []
    for item in raw:
        short = str(item.get("ShortName") or "").strip()
        if not short:
            continue
        locale = str(item.get("Locale") or "-".join(short.split("-")[:2]))
        lang, region, variant = _edge_locale_parts(locale)
        group_name = EDGE_LANG_NAMES.get(lang, lang.upper())
        group_flag = EDGE_LANG_FLAGS.get(lang) or _region_flag(region) or "🌐"
        if variant and variant.lower() in {"cans", "latn"}:
            tag = "-".join(p for p in (variant, region) if p)
        elif variant:
            tag = f"{region}-{variant}" if region else variant
        else:
            tag = region
        display = f"{group_name} ({tag})" if tag else group_name

        voice_part = short.split("-")[-1]
        name = re.sub(r"Neural$", "", voice_part)
        name = re.sub(r"(Multilingual|Expressive)$", r" \1", name) or voice_part
        gender = "female" if str(item.get("Gender", "")).lower().startswith("female") else "male"
        catalogue.append(
            {
                "id": EDGE_PREFIX + short,
                "name": name,
                "gender": gender,
                "language": locale.lower(),
                "language_name": display,
                "flag": _region_flag(region) or group_flag,
                "group": lang,
                "group_name": group_name,
                "group_flag": group_flag,
                "top": short in EDGE_TOP_VOICES,
                "kind": "edge",
                "provider": "Edge Neural",
            }
        )
    # Group by language; surface the curated "Top" voices first in each group.
    catalogue.sort(
        key=lambda v: (
            v["group"],
            v["language"],
            not v["top"],
            v["gender"] != "female",
            v["name"],
        )
    )
    return catalogue


async def _fetch_edge_voices() -> list[dict[str, Any]]:
    import edge_tts

    raw = await asyncio.wait_for(edge_tts.list_voices(), timeout=20)
    return build_edge_catalogue(raw)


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
    "edge_count": 0,
}
voices: list[dict[str, Any]] = []
voice_ids: set[str] = set()
executor = ThreadPoolExecutor(max_workers=MAX_CONCURRENCY, thread_name_prefix="tts")
cache: "OrderedDict[str, tuple[bytes, Optional[float]]]" = OrderedDict()
state_lock = threading.Lock()


# --------------------------------------------------------------------------- #
# Model acquisition & loading (runs in a background thread)
# --------------------------------------------------------------------------- #
def _download(url: str, dest: Path) -> None:
    """Stream a file to disk, showing progress in the logs."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".part")
    log.info("Downloading %s -> %s", url, dest)
    req = urllib.request.Request(url, headers={"User-Agent": f"ulrion-voice/{VERSION}"})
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

        # Edge Neural voices are optional: if the unofficial service is down or
        # edge-tts is not installed, Kokoro voices still work normally.
        all_voices = list(catalogue)
        edge_count = 0
        if EDGE_TTS_ENABLED:
            edge_t0 = time.time()
            try:
                edge_catalogue = asyncio.run(_fetch_edge_voices())
                if edge_catalogue:
                    all_voices.extend(edge_catalogue)
                    edge_count = len(edge_catalogue)
                    log.info(
                        "Edge neural voices ready — %d voices in %.1fs",
                        edge_count,
                        time.time() - edge_t0,
                    )
            except Exception as exc:  # noqa: BLE001
                log.warning(
                    "Edge neural voices unavailable — serving Kokoro voices only (%s: %s)",
                    type(exc).__name__,
                    exc,
                )

        with state_lock:
            state["kokoro"] = kokoro
            voices[:] = all_voices
            voice_ids.clear()
            voice_ids.update(v["id"] for v in all_voices)
            state["edge_count"] = edge_count
            state["status"] = "ready"
            state["loaded_at"] = time.time()
            state["load_seconds"] = round(time.time() - t0, 2)
        log.info(
            "Model ready in %.1fs — %d voices across %d languages (%d Kokoro + %d Edge)",
            state["load_seconds"],
            len(all_voices),
            len({v.get("group") or v.get("language") for v in all_voices}),
            len(catalogue),
            edge_count,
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
    title="Ulrion Voice TTS API",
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
    voice: str = Field("af_heart", max_length=80)
    speed: float = Field(1.0, ge=0.5, le=2.0)
    lang: Optional[str] = Field(None, max_length=10, description="Optional language override (Kokoro voices)")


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


def _edge_rate(speed: float) -> str:
    """Map Ulrion Voice speed (0.5–2.0×) to edge-tts's relative rate string."""
    pct = max(-50, min(100, int(round((speed - 1.0) * 100))))
    return f"{pct:+d}%"


async def _synthesize_edge(text: str, short_name: str, speed: float) -> tuple[bytes, None]:
    """Stream MP3 audio from Microsoft's Edge read-aloud service via edge-tts."""
    try:
        import edge_tts
    except ImportError as exc:  # pragma: no cover - optional dependency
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
    return data, None


def _service_info() -> dict[str, Any]:
    model = "Kokoro-82M (Apache-2.0)"
    if state.get("edge_count"):
        model += f" + {state['edge_count']} Microsoft Edge Neural voices (unofficial edge-tts client)"
    return {
        "name": "Ulrion Voice TTS API",
        "version": VERSION,
        "status": state["status"],
        "docs": "/docs",
        "endpoints": {
            "health": "GET /health",
            "voices": "GET /api/voices",
            "speak": "POST /api/tts  {\"text\": \"...\", \"voice\": \"af_heart\", \"speed\": 1.0}",
        },
        "model": model,
        "providers": ["Kokoro-82M"] + (["Microsoft Edge Neural (edge-tts)"] if state.get("edge_count") else []),
    }


@app.get("/")
def root() -> Any:
    """Serve the Ulrion Voice website when ../docs is present, else API info."""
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
        edge_count = state["edge_count"]
        kokoro_count = sum(1 for v in voices if v.get("kind") != "edge")
        payload = {
            "status": state["status"],
            "ready": state["status"] == "ready",
            "version": VERSION,
            "model": state["model_file"],
            "model_name": "Kokoro-82M + Edge Neural" if edge_count else "Kokoro-82M",
            "uptime_seconds": round(time.time() - state["started_at"], 1),
            "load_seconds": state["load_seconds"],
            "max_text_length": MAX_TEXT_LENGTH,
            "voice_count": len(voices),
            "kokoro_voice_count": kokoro_count,
            "edge_voice_count": edge_count,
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
    langs: "OrderedDict[str, dict[str, Any]]" = OrderedDict()
    with state_lock:
        snapshot = list(voices)
    for v in snapshot:
        key = v.get("group") or v.get("language") or "en-us"
        if key not in langs:
            langs[key] = {
                "code": key,
                "name": v.get("group_name") or v.get("language_name") or key,
                "flag": v.get("group_flag") or v.get("flag") or "🌐",
                "count": 0,
            }
        langs[key]["count"] += 1
    return {
        "voices": snapshot,
        "languages": list(langs.values()),
        "voice_count": len(snapshot),
        "edge_enabled": EDGE_TTS_ENABLED,
        "version": VERSION,
    }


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

    is_edge = voice.startswith(EDGE_PREFIX)
    if is_edge:
        lang = voice.split(":", 1)[1].lower()
    else:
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
        audio_bytes, duration = cache[cache_key]
        cache.move_to_end(cache_key)
        cached = True
    else:
        try:
            if is_edge:
                short_name = voice.split(":", 1)[1]
                audio_bytes, duration = await _synthesize_edge(text, short_name, speed)
            else:
                loop = asyncio.get_running_loop()
                audio_bytes, duration = await loop.run_in_executor(
                    executor, _synthesize, kokoro, text, voice, speed, lang
                )
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        except Exception as exc:  # noqa: BLE001
            log.exception("Synthesis failed")
            raise HTTPException(status_code=500, detail=f"Synthesis failed: {exc}") from exc
        cached = False
        if CACHE_SIZE:
            cache[cache_key] = (audio_bytes, duration)
            cache.move_to_end(cache_key)
            while len(cache) > CACHE_SIZE:
                cache.popitem(last=False)

    elapsed = time.perf_counter() - t0
    dur_log = f"{duration:.2f}s" if duration is not None else "?"
    log.info(
        "tts voice=%s lang=%s speed=%.2f chars=%d -> %s audio in %.2fs%s",
        voice,
        lang,
        speed,
        len(text),
        dur_log,
        elapsed,
        " (cached)" if cached else "",
    )

    fmt = "mp3" if is_edge else "wav"
    media_type = "audio/mpeg" if is_edge else "audio/wav"
    headers = {
        "Content-Disposition": f'inline; filename="ulrion-voice-speech.{fmt}"',
        "Cache-Control": "no-store",
        "X-Voice": voice,
        "X-Audio-Format": fmt,
        "X-Generation-Time": f"{elapsed:.2f}",
        "X-Cached": "true" if cached else "false",
    }
    if duration is not None:
        headers["X-Duration-Seconds"] = f"{duration:.2f}"

    return Response(content=audio_bytes, media_type=media_type, headers=headers)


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
