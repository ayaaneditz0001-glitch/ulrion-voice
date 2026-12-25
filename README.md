# Ulrion Voice — free text to speech, no character quotas

**Ulrion Voice** turns any text into natural, human-like speech in seconds. Sign in with a free account (Google or email) to use the studio, save favourite voices, and sync your history across devices. No character quotas, no watermarks, no credit card.

- **Website (GitHub Pages):** https://ayaaneditz0001-glitch.github.io/ulrion-voice/
- **Source (GitHub):** https://github.com/ayaaneditz0001-glitch/ulrion-voice
- **Created by Ayaan — portfolio:** https://ayaaneditz0001-glitch.github.io/ayan_portfolio_/
- **Cloud TTS backend:** a self-hosted FastAPI service in [`backend/`](backend/), currently running free on GitHub Codespaces at https://vocalis-tts-xrvwpx4jpjww36595-7860.app.github.dev (available while the Codespace is running; the site falls back to in-browser AI when it is stopped).

The core model is [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache-2.0) — a compact, open-weight neural TTS model with 82M parameters that sounds great and runs comfortably on a CPU. The cloud backend can also serve ~300 **Microsoft Edge Neural** voices through the optional, open-source `edge-tts` client (an unofficial consumer service — see [Voice providers & licensing](#voice-providers--licensing)).

---

## Highlights

- **Three engines, automatic fallback**
  - **Cloud server** — requests go to the Ulrion Voice FastAPI backend. Kokoro voices return 24 kHz WAV (41 voices across 7 languages: English US & UK, Spanish, French, Hindi, Italian, Brazilian Portuguese); ~300 Edge Neural voices across 75+ languages return MP3. Search the voice picker by name, accent or language; ★ Top marks the most natural Edge voices. No work on the visitor's device.
  - **In-browser AI** — Kokoro runs entirely in the browser via WebAssembly ([kokoro-js](https://www.npmjs.com/package/kokoro-js)); 28 English voices. The model downloads once and is cached by the browser.
  - **Device voices** — uses the operating system's built-in speech synthesis; instant, offline, and downloadable audio is not available.
- **No server? Still works.** If the cloud backend is offline or not configured, the site falls back to the in-browser AI engine automatically.
- **Real waveform player** — decoded audio peaks drawn as a gradient waveform; click or drag to seek.
- **WAV & MP3 downloads** — 16-bit mono PCM WAV at 24 kHz from Kokoro; MP3 from Edge Neural voices. Download any cloud or in-browser generation.
- **Recent generations** — last 6 results kept in memory for the session; replay or download anytime.
- **Auto-waking backend** — when a sleeping server comes back online, the site shows "waking the server" progress and keeps polling (handles free-tier cold starts).
- **Bring your own server** — visitors can click the status pill in the top-right to point the site at any Ulrion Voice backend, with an optional API key.
- **Accounts required (Firebase Authentication)** — sign in with **Continue with Google** or an email + password to use the studio. Includes account settings (display name, password change, delete account), **saved favourite voices**, and **synced generation history** across devices (via Firestore). Passwords never touch the Ulrion Voice server.
- **Accessible, responsive UI** — keyboard friendly (`Ctrl/⌘ + Enter` to generate), focus states, ARIA live regions, works on mobile.

---

## Repository layout

```
ulrion-voice/
├── docs/                  # Static website (GitHub Pages source: main /docs)
│   ├── index.html         # Markup (studio, FAQ, account dialog)
│   └── assets/
│       ├── styles.css     # Styling (dark glassmorphism, violet → pink gradient)
│       ├── config.js      # apiBase / apiKey + public Firebase web config
│       ├── app.js         # Engines, waveform player, history, server dialog
│       └── auth.js        # Optional Google / email-password accounts (Firebase)
├── .devcontainer/         # One-click GitHub Codespaces free backend (auto-setup + auto-start)
│   ├── devcontainer.json
│   ├── setup.sh
│   └── start.sh
├── backend/               # FastAPI TTS server (also a Docker image / HF Space layout)
│   ├── app.py             # API + optional static hosting of ../docs
│   ├── requirements.txt
│   ├── Dockerfile         # Bakes the int8 model at build time, port 7860
│   ├── .dockerignore
│   └── README.md          # Backend + deployment docs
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
window.ULRION_CONFIG = window.VOCALIS_CONFIG = {
  apiBase: "http://localhost:7860",
  apiKey: "",
  firebase: {
    apiKey: "AIzaSy…",                 // public Firebase web config
    authDomain: "ulrion-voice.firebaseapp.com",
    projectId: "ulrion-voice",
    appId: "1:53395739419:web:…",
  },
};
```

---

## Deploy the website (GitHub Pages)

The site is plain static files in `docs/` and is already configured for GitHub Pages:

1. Push this repository to GitHub.
2. **Settings → Pages → Build and deployment:** Source **Deploy from a branch**, Branch **main**, folder **/docs** → Save.
3. Live at `https://<username>.github.io/ulrion-voice/`.

No build step, no server environment variables, no secret keys in the frontend. After the backend is live, put its URL in `docs/assets/config.js` (`apiBase`) and push.

---

## Accounts (Firebase Authentication + Firestore sync)

A free account is **required** to use the studio. This enables synced favourites and history across devices. The account layer uses Google Firebase Authentication + Cloud Firestore from the static frontend (no backend changes, no admin SDK):

- **Project:** [`ulrion-voice`](https://console.firebase.google.com/project/ulrion-voice/authentication/providers) (`53395739419`)
- **Enabled providers:** **Google** and **Email/Password**
- **Authorized domains:** `ayaaneditz0001-glitch.github.io`, `ulrion-voice.firebaseapp.com`, `ulrion-voice.web.app`, `localhost`
- **Web config:** stored in `docs/assets/config.js` under `firebase` — these values are public by design (access is controlled by authorized domains and Firebase security rules, not by hiding the API key)
- **What's included:** "Continue with Google" popup (falls back to redirect if popups are blocked), email + password sign-up and sign-in, forgot-password email, post-signup verification email with resend, session persistence, and an account menu with sign-out

Firebase web API keys can be abused for sign-up spam if quotas are not watched — enable **App Check** or Firebase's email-enumeration protection in the console if the site gets popular. To use a different Firebase project, replace the `firebase` block in `docs/assets/config.js` and add your site's domain under **Authentication → Settings → Authorized domains**.

The cloud TTS API itself stays open and unauthenticated; accounts do not gate generation or downloads.

---

## Deploy the cloud backend (free)

The [`backend/`](backend/) folder is a complete FastAPI + Docker service. The website automatically falls back to in-browser AI whenever the cloud server is offline, so the backend URL can be added or changed at any time.

### Option A — GitHub Codespaces (free, no credit card, config included)

This repository ships a ready `.devcontainer/`: creating a Codespace installs the backend, caches the ~136 MB model in the workspace and starts the API on port 7860 on every start.

1. On GitHub open the repo → **Code → Codespaces → Create codespace on main** (or run `gh codespace create -R ayaaneditz0001-glitch/ulrion-voice`). First start takes ~2 minutes.
2. Wait for `Ulrion Voice backend starting on port 7860` in the terminal, then open the **Ports** tab → right-click port **7860** → **Port Visibility → Public** (or run `gh codespace ports visibility 7860:public -c <codespace-name>`).
3. Your API URL is `https://<codespace-name>-7860.app.github.dev`; open `.../health` and confirm `"ready": true`. (Current live instance: `https://vocalis-tts-xrvwpx4jpjww36595-7860.app.github.dev`, codespace name `vocalis-tts-xrvwpx4jpjww36595`, configured in `docs/assets/config.js`.)
4. Put that URL into `docs/assets/config.js` (`apiBase`) and push.

The Codespace is already set up and wired into the live site. You can manage it with `gh codespace stop -c vocalis-tts-xrvwpx4jpjww36595` and `gh codespace start -c vocalis-tts-xrvwpx4jpjww36595`.

Free personal accounts include **120 core-hours/month** (60 hours on the default 2-core machine) and 15 GB-month storage. A Codespace stops after its idle timeout (30 min by default, up to 240 min in [Codespaces settings](https://github.com/settings/codespaces)); use `gh codespace stop` / `gh codespace start` or the GitHub UI to manage it. After a restart the forwarded URL is the same and the backend starts automatically. While the Codespace is stopped, the website automatically uses in-browser AI.

### Option B — Other free or nearly-free hosts

| Host | Free offer | Card required? | Notes |
| --- | --- | --- | --- |
| Hugging Face Docker Space | Free CPU tier | No | ⚠️ New Docker/Gradio Spaces on free CPU now return HTTP 402 and require PRO (~$9/mo). `backend/` still works as-is on a PRO Space. |
| Google Cloud Run | 180k vCPU-s + 360k GiB-s + 2M requests per month | Yes (billing account) | Bakes the model into the image and scales to zero. Requests over the free tier are billed. |
| Oracle Cloud Always Free | ARM Ampere A1 VM (up to 4 OCPU / 24 GB RAM) | Yes (verification) | Best truly permanent free VM, but ARM capacity can be hard to get. |
| Modal Starter | $30/month in free compute credits | Yes (payment method on file) | Serverless FastAPI via `@modal.asgi_app()`; usage beyond the credits is billed. |
| Scaleway Serverless Containers | 400k GB-s + 200k vCPU-s per month | Verification may be required | About 55 hours/month at 1 vCPU / 2 GB, scale-to-zero. |
| Render Free | 512 MB / 0.1 CPU web service | No | Spins down after 15 min. 0.1 CPU / 512 MB is likely too slow or out of memory for Kokoro. |
| Your own PC + tunnel | `cloudflared` quick tunnel or ngrok | No | Free, but the PC must stay on; a quick-tunnel URL changes each restart. |

The [`backend/`](backend/) folder also builds as a normal Docker image for any VPS, Fly.io, Railway or paid host:

```bash
docker build -t vocalis-tts backend
docker run --rm -p 7860:7860 vocalis-tts
```

### Optional hardening

Set these in your host's environment (for a Codespace, prefix the start command, e.g. `API_KEY=... bash .devcontainer/start.sh`):

| Variable | Purpose |
| --- | --- |
| `API_KEY` | Require `X-API-Key` / `Authorization: Bearer` on `/api/tts`. Put the same key in `apiKey` in `config.js` (or let visitors enter it in the server dialog). |
| `ALLOWED_ORIGINS` | Restrict CORS, e.g. `https://ayaaneditz0001-glitch.github.io`. Default is `*`. |
| `MAX_TEXT_LENGTH` | Per-request character limit (default `5000`, matching the website). |
| `MAX_CONCURRENCY` | Parallel synthesis workers (default `1`, best for CPU). |
| `EDGE_TTS_ENABLED` | Add ~300 Microsoft Edge Neural voices via `edge-tts` (default `1`; set `0` to serve Kokoro only). |
| `EDGE_TTS_TIMEOUT` | Seconds to wait for an Edge voice request (default `45`). |

---

## How it works

```
 Visitor's browser
 ┌────────────────────────────────────────────────────────────┐
 │  docs/ (GitHub Pages)                                      │
 │   • Cloud server  ──POST /api/tts──────────────┐           │
 │   • In-browser AI ──kokoro-js (WASM) locally    │           │
 │   • Device voices ──SpeechSynthesis locally     │           │
 │   • Waveform player, history, WAV/MP3 download  │           │
 └─────────────────────────────────────────────────┼───────────┘
                                                   ▼
                         backend/ (FastAPI + kokoro-onnx + edge-tts)
                           GET  /health      readiness probe
                           GET  /api/voices  350 voices, 79 language groups
                           POST /api/tts     Kokoro → audio/wav, Edge → audio/mpeg
                           GET  /docs        interactive OpenAPI docs
```

- The backend loads the quantized int8 ONNX model in a background thread on startup, so `/health` answers immediately with `loading` rather than hanging.
- Kokoro synthesis runs in a worker pool; results are peak-normalized, encoded as 16-bit PCM WAV and cached in memory for identical requests.
- Edge Neural voices are streamed from Microsoft's read-aloud service with `edge-tts`, returned as MP3, and cached the same way. If listing Edge voices fails, the backend simply serves the 41 Kokoro voices.
- The frontend probes `/health` on load. If the server is configured and waking, it polls until ready and switches to the cloud engine; if it stays offline, the visitor keeps the in-browser engine with no interruption.

### Voice providers & licensing

| Provider | Voices | Audio | Rights / caveats |
| --- | --- | --- | --- |
| Kokoro-82M (local ONNX) | 41, 7 languages | WAV | Apache-2.0; generated speech is safe for commercial use. |
| Microsoft Edge Neural (`edge-tts`) | ~300, 75+ languages | MP3 | Unofficial client for Microsoft's consumer Edge "read aloud" service. Free to use, but no SLA, voices/rate limits can change, and commercial use is subject to Microsoft's terms — use Kokoro or a licensed service (e.g. Azure Speech) for monetized productions. Disable with `EDGE_TTS_ENABLED=0`. |
| In-browser Kokoro (`kokoro-js`) | 28 English | WAV | Apache-2.0; runs on the visitor's device with no quota. |

## API quick reference

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/` | The Ulrion Voice website when `../docs` is present (local run), otherwise service info |
| `GET` | `/api/info` | Service info JSON |
| `GET` | `/health` | `200` ready, `503` loading, `500` load error. JSON includes `status`, `ready`, `voice_count`, `kokoro_voice_count`, `edge_voice_count`, … |
| `GET` | `/api/voices` | `{voices: [{id, name, gender, language, language_name, flag, group, group_name, group_flag, top, kind, provider}], languages: […], voice_count}` |
| `POST` | `/api/tts` | JSON `{text, voice?, speed?, lang?}` → `audio/wav` (Kokoro) or `audio/mpeg` (Edge voices with `edge:` prefix), with `X-Audio-Format`, `X-Duration-Seconds` (Kokoro), `X-Generation-Time`, `X-Cached` headers. |
| `GET` | `/docs` | Swagger UI |

```bash
# Kokoro voice → WAV
curl -X POST "https://vocalis-tts-xrvwpx4jpjww36595-7860.app.github.dev/api/tts" \
  -H "Content-Type: application/json" \
  -d '{"text": "Hello from Ulrion Voice!", "voice": "af_heart", "speed": 1.0}' \
  --output speech.wav

# Edge Neural voice → MP3 (voice ids come from GET /api/voices)
curl -X POST "https://vocalis-tts-xrvwpx4jpjww36595-7860.app.github.dev/api/tts" \
  -H "Content-Type: application/json" \
  -d '{"text": "Hello from Ulrion Voice!", "voice": "edge:en-US-AvaMultilingualNeural", "speed": 1.0}' \
  --output speech.mp3
```

Errors use `{"detail": "..."}` with status `401` (bad API key), `422` (invalid input) or `503` (model still loading / failed).

## Tech stack

- **Frontend:** vanilla HTML, CSS and JavaScript — no build step, no framework, no analytics or ad tracking. Fonts: Sora + Inter (Google Fonts). Neural in-browser engine: `kokoro-js@1.2.1` via jsDelivr. Optional accounts: Firebase JS SDK `13.5.1` (Auth) via gstatic ES modules.
- **Backend:** Python 3.12, FastAPI, Uvicorn, `kokoro-onnx==0.6.1` (onnxruntime + espeak-ng phonemizer), `edge-tts==7.4.2` (optional Edge Neural voices), NumPy. Docker image based on `python:3.12-slim`.
- **Model files:** `kokoro-v1.0.int8.onnx` (~109 MB) and `voices-v1.0.bin` (~27 MB) from the [kokoro-onnx v1.1 release](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.1).

## Credits & licenses

- [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) model weights — Apache-2.0. Generated speech is yours to use.
- [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) — MIT.
- [edge-tts](https://github.com/rany2/edge-tts) — LGPL-3.0 / MIT; unofficial client for Microsoft Edge's online read-aloud voices. Not affiliated with or endorsed by Microsoft; check Microsoft's terms before commercial use.
- [kokoro-js](https://github.com/hexgrad/kokoro) / Transformers.js - Apache-2.0.
- [Firebase Authentication](https://firebase.google.com/docs/auth) (optional accounts) — Google Firebase JS SDK, Apache-2.0.
- eSpeak NG phonemizer (bundled via `espeakng-loader`) — GPL-3.0 (used as a separate library).
- Ulrion Voice application code — MIT (or your preferred license).
