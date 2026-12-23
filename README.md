# Vocalis — free, unlimited text to speech

**Vocalis** turns any text into natural, human-like speech in seconds. No sign-up, no character quotas, no watermarks, no credit card.

- **Website (GitHub Pages):** https://ayaaneditz0001-glitch.github.io/vocalis/
- **Cloud TTS backend:** a self-hosted FastAPI service in [`backend/`](backend/) that you deploy once (free Hugging Face Docker Space ready), then connect from the website.

The model is [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache-2.0) — a compact, open-weight neural TTS model with 82M parameters that sounds great and runs comfortably on a CPU.

---

## Highlights

- **Three engines, automatic fallback**
  - **Cloud server** — requests go to the Vocalis FastAPI backend; returns 24 kHz WAV. 41 voices across 7 languages: English (US & UK), Spanish, French, Hindi, Italian and Brazilian Portuguese. No work on the visitor's device.
  - **In-browser AI** — Kokoro runs entirely in the browser via WebAssembly ([kokoro-js](https://www.npmjs.com/package/kokoro-js)); 28 English voices. The model downloads once and is cached by the browser.
  - **Device voices** — uses the operating system's built-in speech synthesis; instant, offline, and downloadable audio is not available.
- **No server? Still works.** If the cloud backend is offline or not configured, the site falls back to the in-browser AI engine automatically.
- **Real waveform player** — decoded audio peaks drawn as a gradient waveform; click or drag to seek.
- **WAV downloads** — 16-bit mono PCM WAV, 24 kHz. Download any cloud or in-browser generation.
- **Recent generations** — last 6 results kept in memory for the session; replay or download anytime.
- **Auto-waking backend** — when a sleeping server comes back online, the site shows "waking the server" progress and keeps polling (handles free-tier cold starts).
- **Bring your own server** — visitors can click the status pill in the top-right to point the site at any Vocalis backend, with an optional API key.
- **Accessible, responsive UI** — keyboard friendly (`Ctrl/⌘ + Enter` to generate), focus states, ARIA live regions, works on mobile.

---

## Repository layout

```
vocalis/
├── docs/                  # Static website (GitHub Pages source: main /docs)
│   ├── index.html         # Markup
│   └── assets/
│       ├── styles.css     # Styling (dark glassmorphism, violet → pink gradient)
│       ├── config.js      # apiBase / apiKey for the cloud backend
│       └── app.js         # Engines, waveform player, history, server dialog
├── backend/               # FastAPI TTS server (also a ready HF Docker Space)
│   ├── app.py             # API + optional static hosting of ../docs
│   ├── requirements.txt
│   ├── Dockerfile         # Bakes the int8 model at build time, port 7860
│   ├── .dockerignore
│   └── README.md          # Backend + deployment docs (HF Space front matter)
└── README.md
```

---

## Quick start (local)

### 1. Run the backend (optional but recommended)

```bash
cd backend
python -m venv .venv

# Windows: .venv\Scripts\activate
source .venv/bin/activate

pip install -r requirements.txt
python app.py
```

Open <http://localhost:7860> — the server serves both the API (under `/api/*`, `/health`, `/docs`) and the website from `../docs` (when present). The first run downloads the ~136 MB model files into `backend/models/`.

Or with Docker:

```bash
docker build -t vocalis-tts backend
docker run --rm -p 7860:7860 vocalis-tts
```

### 2. Run the frontend standalone (optional)

Any static file server works, e.g. `python -m http.server 5173 --directory docs`, or simply open `docs/index.html`. The in-browser AI and device voices need no backend. To use the cloud engine when the site is served from a different origin, set `apiBase` in `docs/assets/config.js`:

```js
window.VOCALIS_CONFIG = {
  apiBase: "http://localhost:7860",
  apiKey: "",
};
```

---

## Deploy the website (GitHub Pages)

The site is plain static files in `docs/` and is already configured for GitHub Pages:

1. Push this repository to GitHub.
2. **Settings → Pages → Build and deployment:** Source **Deploy from a branch**, Branch **main**, folder **/docs** → Save.
3. Live at `https://<username>.github.io/vocalis/`.

No build step, no environment variables, no secrets in the frontend. After the backend is live, put its URL in `docs/assets/config.js` (`apiBase`) and push.

---

## Deploy the cloud backend (free)

The [`backend/`](backend/) folder is a complete Docker app that deploys to **Hugging Face Spaces** on the free CPU tier. Full instructions live in [`backend/README.md`](backend/README.md).

Short version:

1. Create a **Docker** Space at <https://huggingface.co/new-space> (free CPU basic, public).
2. Upload `backend/Dockerfile`, `app.py`, `requirements.txt`, `README.md`, `.dockerignore` to the Space (web UI drag-and-drop or `hf upload`).
3. Wait for the first build (~3–5 min). API: `https://<username>-<space-name>.hf.space`.
4. Put that URL into `docs/assets/config.js`:

   ```js
   window.VOCALIS_CONFIG = {
     apiBase: "https://<username>-<space-name>.hf.space",
     apiKey: "",
   };
   ```

   Commit and push. Visitors can still override it from the status pill if needed.

Free Spaces sleep after a period without traffic; the first request wakes them and the website handles this with a progress indicator and retries. Any Docker host (VPS, Render, Koyeb, Railway) works as well — see `backend/README.md`.

### Optional hardening

Set these in the Space's **Settings → Variables and secrets** (or your host's environment):

| Variable | Purpose |
| --- | --- |
| `API_KEY` | Require `X-API-Key` / `Authorization: Bearer` on `/api/tts`. Put the same key in `apiKey` in `config.js` (or let visitors enter it in the server dialog). |
| `ALLOWED_ORIGINS` | Restrict CORS, e.g. `https://ayaaneditz0001-glitch.github.io`. Default is `*`. |
| `MAX_TEXT_LENGTH` | Per-request character limit (default `5000`, matching the website). |
| `MAX_CONCURRENCY` | Parallel synthesis workers (default `1`, best for CPU). |

---

## How it works

```
 Visitor's browser
 ┌────────────────────────────────────────────────────────────┐
 │  docs/ (GitHub Pages)                                      │
 │   • Cloud server  ──POST /api/tts──────────────┐           │
 │   • In-browser AI ──kokoro-js (WASM) locally    │           │
 │   • Device voices ──SpeechSynthesis locally     │           │
 │   • Waveform player, history, WAV download      │           │
 └─────────────────────────────────────────────────┼───────────┘
                                                   ▼
                         backend/ (FastAPI + kokoro-onnx)
                           GET  /health      readiness probe
                           GET  /api/voices  41 voices, 7 languages
                           POST /api/tts     {text, voice, speed} → audio/wav
                           GET  /docs        interactive OpenAPI docs
```

- The backend loads the quantized int8 ONNX model in a background thread on startup, so `/health` answers immediately with `loading` rather than hanging.
- Synthesis runs in a worker pool; results are peak-normalized, encoded as 16-bit PCM WAV and cached in memory for identical requests.
- The frontend probes `/health` on load. If the server is configured and waking, it polls until ready and switches to the cloud engine; if it stays offline, the visitor keeps the in-browser engine with no interruption.

## API quick reference

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/` | The Vocalis website when `../docs` is present (local run), otherwise service info |
| `GET` | `/api/info` | Service info JSON |
| `GET` | `/health` | `200` ready, `503` loading, `500` load error. JSON includes `status`, `ready`, `voice_count`, … |
| `GET` | `/api/voices` | `{voices: [{id, name, gender, language, language_name, flag, top}], languages: […]}` |
| `POST` | `/api/tts` | JSON `{text, voice?, speed?}` → `audio/wav` with `X-Duration-Seconds`, `X-Generation-Time`, `X-Cached` headers. |
| `GET` | `/docs` | Swagger UI |

```bash
curl -X POST "https://<your-space>.hf.space/api/tts" \
  -H "Content-Type: application/json" \
  -d '{"text": "Hello from Vocalis!", "voice": "af_heart", "speed": 1.0}' \
  --output speech.wav
```

Errors use `{"detail": "..."}` with status `401` (bad API key), `422` (invalid input) or `503` (model still loading / failed).

## Tech stack

- **Frontend:** vanilla HTML, CSS and JavaScript — no build step, no framework, no tracking. Fonts: Sora + Inter (Google Fonts). Neural in-browser engine: `kokoro-js@1.2.1` via jsDelivr.
- **Backend:** Python 3.12, FastAPI, Uvicorn, `kokoro-onnx==0.6.1` (onnxruntime + espeak-ng phonemizer), NumPy. Docker image based on `python:3.12-slim`.
- **Model files:** `kokoro-v1.0.int8.onnx` (~109 MB) and `voices-v1.0.bin` (~27 MB) from the [kokoro-onnx v1.1 release](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.1).

## Credits & licenses

- [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) model weights — Apache-2.0. Generated speech is yours to use.
- [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) — MIT.
- [kokoro-js](https://github.com/hexgrad/kokoro) / Transformers.js — Apache-2.0.
- eSpeak NG phonemizer (bundled via `espeakng-loader`) — GPL-3.0 (used as a separate library).
- Vocalis application code — MIT (or your preferred license).
