---
title: Ulrion Voice TTS API
emoji: 🎙️
colorFrom: purple
colorTo: pink
sdk: docker
app_port: 7860
pinned: false
license: apache-2.0
short_description: Free neural text-to-speech API (Kokoro-82M + Edge Neural)
---

# Ulrion Voice TTS API

Created by Ayaan — portfolio: https://ayaaneditz0001-glitch.github.io/ayan_portfolio_/

Free, open-source neural text-to-speech API powered by [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache-2.0) running on CPU via `kokoro-onnx` + FastAPI. Optionally adds ~300 Microsoft Edge Neural voices (75+ languages) through the open-source `edge-tts` client.

> **Edge Neural caveat:** those voices come from Microsoft's consumer Edge read-aloud service via an unofficial client — free to use, but no SLA, voice list/rate limits can change, and commercial use is subject to Microsoft's terms. Set `EDGE_TTS_ENABLED=0` to serve only the Apache-2.0 Kokoro voices (41).

This folder is a complete **Docker** service (also laid out as a Hugging Face Docker Space).

## Deploy to Hugging Face Spaces (requires PRO for Docker Spaces)

> **Heads-up:** Hugging Face now returns HTTP 402 when creating a Docker/Gradio Space on the free CPU tier — a PRO subscription (~$9/mo) is required. The files below still work as-is on a PRO Space.

1. Create a Space at [huggingface.co/new-space](https://huggingface.co/new-space):
   - SDK: **Docker**
   - Hardware: **CPU basic (free)**
   - Visibility: Public
2. Upload the contents of this folder (`Dockerfile`, `app.py`, `requirements.txt`, `README.md`) to the Space — drag & drop in the web UI, or with the CLI:

   ```bash
   pip install -U huggingface_hub
   hf auth login
   hf upload <your-username>/vocalis-tts . --repo-type space
   ```
3. Wait ~3–5 minutes for the first build. Your API is live at:

   ```
   https://<your-username>-vocalis-tts.hf.space
   ```

4. Open the Ulrion Voice website → click the **engine status pill** (top right) → paste that URL → **Save & test**.

> A sleeping Space wakes on the first request; the Ulrion Voice website handles this with a progress indicator and retries.

## Free alternative: GitHub Codespaces (no credit card)

The repository root includes a `.devcontainer/` that installs the backend, caches the model in the workspace and starts it on port 7860. From the GitHub repo choose **Code → Codespaces → Create codespace on main**, then make port **7860** public (`gh codespace ports visibility 7860:public -c <codespace-name>`). The API is at `https://<codespace-name>-7860.app.github.dev`. Free personal accounts include 120 core-hours/month; the Codespace stops after its idle timeout and the site falls back to in-browser AI while it is stopped.

Current live deployment: `https://vocalis-tts-xrvwpx4jpjww36595-7860.app.github.dev` (codespace `vocalis-tts-xrvwpx4jpjww36595`), wired into `docs/assets/config.js`.

See the root [`README.md`](../README.md#deploy-the-cloud-backend-free) for Google Cloud Run, Oracle Cloud Always Free, Modal, Scaleway and other options.

## Run locally

```bash
pip install -r requirements.txt
python app.py            # downloads the model (~136 MB) on first run -> http://localhost:7860
```

Open <http://localhost:7860/docs> for the interactive API documentation.

## API

| Method | Path          | Description |
| ------ | ------------- | ----------- |
| GET    | `/`           | The Ulrion Voice website when `../docs` is present, otherwise service info |
| GET    | `/api/info`   | Service info JSON |
| GET    | `/health`     | `{status, ready, voice_count, kokoro_voice_count, edge_voice_count, ...}` — poll until `ready: true` |
| GET    | `/api/voices` | Voices + languages (Kokoro `af_heart`, Edge `edge:en-US-AvaMultilingualNeural`, …) |
| POST   | `/api/tts`    | JSON `{text, voice?, speed?, lang?}` → `audio/wav` (Kokoro, 24 kHz mono) or `audio/mpeg` (Edge voices); headers include `X-Audio-Format` |

```bash
# Kokoro voice → WAV
curl -X POST "https://<your-backend>/api/tts" \
  -H "Content-Type: application/json" \
  -d '{"text": "Hello from Ulrion Voice!", "voice": "af_heart", "speed": 1.0}' \
  --output speech.wav

# Edge Neural voice → MP3
curl -X POST "https://<your-backend>/api/tts" \
  -H "Content-Type: application/json" \
  -d '{"text": "Hello from Ulrion Voice!", "voice": "edge:en-US-AvaMultilingualNeural", "speed": 1.0}' \
  --output speech.mp3
```

Limits: up to 5,000 characters per request, `speed` between 0.5 and 2.0. Kokoro voices are grouped by language: `a*` English (US), `b*` English (UK), `e*` Spanish, `f*` French, `h*` Hindi, `i*` Italian, `p*` Portuguese (BR). Edge voice ids are `edge:<ShortName>` from `GET /api/voices`.

## Environment variables

| Variable          | Default                    | Purpose |
| ----------------- | -------------------------- | ------- |
| `PORT`            | `7860`                     | Port to listen on |
| `MODEL_FILE`      | `kokoro-v1.0.int8.onnx`    | Use `kokoro-v1.0.fp16.onnx` (156 MB) or `kokoro-v1.0.onnx` (310 MB) for slightly higher fidelity at the cost of speed/RAM |
| `MAX_TEXT_LENGTH` | `5000`                     | Characters allowed per request |
| `API_KEY`         | *(empty)*                  | When set, requests must include `X-API-Key: <key>` or `Authorization: Bearer <key>` |
| `ALLOWED_ORIGINS` | `*`                        | Comma-separated CORS origins (e.g. `https://you.github.io`) |
| `MAX_CONCURRENCY` | `1`                        | Parallel synthesis workers |
| `CACHE_SIZE`      | `16`                       | Recent results cached in memory |
| `EDGE_TTS_ENABLED` | `1`                       | Set `0` to disable Edge Neural voices (Kokoro only) |
| `EDGE_TTS_TIMEOUT` | `45`                      | Seconds to wait for an Edge Neural response |

## Other hosts

- **Any VPS / machine with Docker:** `docker build -t vocalis-tts . && docker run -p 7860:7860 vocalis-tts`
- **Render / Koyeb / Railway:** deploy this folder as a Docker service; set `PORT` to the platform-provided value. The int8 model needs roughly 400–600 MB RAM.

Licenses: Kokoro-82M weights are Apache-2.0; `kokoro-onnx` is MIT; `edge-tts` is LGPL-3.0 / MIT (unofficial Microsoft Edge read-aloud client — not affiliated with Microsoft); the bundled eSpeak NG phonemizer is GPL-3.0 (used as a separate program/library).
