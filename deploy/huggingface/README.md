---
title: Ulrion Voice TTS
emoji: 🎙️
colorFrom: purple
colorTo: pink
sdk: docker
app_port: 7860
pinned: false
license: apache-2.0
short_description: Free neural text-to-speech backend for Ulrion Voice
---

# Ulrion Voice TTS Backend

Free text-to-speech API powering [Ulrion Voice](https://ayaaneditz0001-glitch.github.io/ulrion-voice/).
Serves 350 voices: 41 Kokoro-82M voices + 309 Microsoft Edge Neural voices.

## How to deploy on Hugging Face Spaces (free, no credit card)

1. Create a free account at https://huggingface.co/join
2. Go to https://huggingface.co/new-space
   - Space name: `ulrion-voice-tts` (any name works)
   - SDK: **Docker** → template **Blank**
   - Hardware: **CPU basic (free)**
   - Visibility: **Public**
3. In the new Space, open **Files → Add file → Upload files** and upload these
   three files from this repository's `backend/` folder:
   - `Dockerfile`
   - `app.py`
   - `requirements.txt`
4. Upload this `README.md` file as well (it sets `sdk: docker` and `app_port: 7860`).
5. Wait for the Space to build and show **Running**.
6. Your backend URL is:

   ```
   https://<your-hf-username>-ulrion-voice-tts.hf.space
   ```

   Check `https://<your-hf-username>-ulrion-voice-tts.hf.space/health` — it should
   return `{"ready":true, ...}`.
7. Send that URL to update `docs/assets/config.js` (`apiBase`).

## Notes

- Free CPU Space has 2 vCPU and 16 GB RAM — plenty for Kokoro-82M + Edge Neural.
- A free public Space sleeps only after 48 hours of inactivity; an uptime monitor
  pinging `/health` every 5 minutes keeps it awake.
- The first build downloads the ~109 MB model into the Docker image, so startup is fast.
- Edge Neural voices are unofficial (via Microsoft Edge's read-aloud service).
