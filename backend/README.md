---
title: Vocalis TTS API
emoji: 🎙️
colorFrom: purple
colorTo: pink
sdk: docker
app_port: 7860
pinned: false
license: apache-2.0
short_description: Free, unlimited neural text-to-speech API (Kokoro-82M)
---

# Vocalis TTS API

Free, open-source neural text-to-speech API powered by [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache-2.0) running on CPU via `kokoro-onnx` + FastAPI.

This folder is a ready-to-upload **Hugging Face Docker Space**.

## Deploy to Hugging Face Spaces (free)

1. Create a free account at [huggingface.co](https://huggingface.co) and a **New Space**:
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

4. Open the Vocalis website → click the **engine status pill** (top right) → paste that URL → **Save & test**.

> Free Spaces sleep after ~48 h without traffic; the first request after a pause wakes the server (usually under a minute). The website handles this automatically and shows a "waking up" message.

## Run locally

```bash
pip install -r requirements.txt
python app.py            # downloads the model (~136 MB) on first run -> http://localhost:7860
```

Open <http://localhost:7860/docs> for the interactive API documentation.

## API

| Method | Path          | Description |
| ------ | ------------- | ----------- |
| GET    | `/`           | The Vocalis website when `../docs` is present, otherwise service info |
| GET    | `/api/info`   | Service info JSON |
| GET    | `/health`     | `{status, ready, voice_count, ...}` — poll until `ready: true` |
| GET    | `/api/voices` | Voices + languages |
| POST   | `/api/tts`    | JSON `{text, voice?, speed?, lang?}` → `audio/wav` (24 kHz mono) |

```bash
curl -X POST "https://<your-space>.hf.space/api/tts" \
  -H "Content-Type: application/json" \
  -d '{"text": "Hello from Vocalis!", "voice": "af_heart", "speed": 1.0}' \
  --output speech.wav
```

Limits: up to 5,000 characters per request, `speed` between 0.5 and 2.0. Voices are grouped by language: `a*` English (US), `b*` English (UK), `e*` Spanish, `f*` French, `h*` Hindi, `i*` Italian, `p*` Portuguese (BR).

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

## Other hosts

- **Any VPS / machine with Docker:** `docker build -t vocalis-tts . && docker run -p 7860:7860 vocalis-tts`
- **Render / Koyeb / Railway:** deploy this folder as a Docker service; set `PORT` to the platform-provided value. The int8 model needs roughly 400–600 MB RAM.

Licenses: Kokoro-82M weights are Apache-2.0; `kokoro-onnx` is MIT; the bundled eSpeak NG phonemizer is GPL-3.0 (used as a separate program/library).
