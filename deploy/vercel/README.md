# Deploying the Edge Neural backend on Vercel (free, no credit card)

Vercel Hobby is free, needs no credit card, has no idle sleep, and provides a
stable `*.vercel.app` HTTPS URL.

## Files

- `api/health.py` — `GET /health` (rewritten to `/api/health`) and `/api/health`
- `api/voices.py` — `GET /api/voices`
- `api/tts.py` — `POST /api/tts` (max 60s runtime)
- `api/index.py` — `GET /api` service info
- `tts_core.py` — shared synthesis/cache helpers
- `tts_voices.py` — baked catalogue of 309 Microsoft Edge Neural voices
- `requirements.txt` — `fastapi`, `edge-tts`
- `vercel.json` — `/health` rewrite + 60s maxDuration for `/api/tts`

Kokoro voices stay available on the website via the **In-browser AI** engine.

## Deploy steps

1. Sign in at https://vercel.com with GitHub (free, no card).
2. **Add New → Project** → import **`ayaaneditz0001-glitch/ulrion-voice`**.
3. Leave defaults (Framework Preset: **Other**, Root Directory: `./`) → **Deploy**.
4. Your backend URL will be shown, e.g. `https://ulrion-voice-eight.vercel.app`.
5. Verify:

   ```
   https://<your-project>.vercel.app/health
   ```

   Expected JSON includes `"ready":true`, `"voice_count":309`.
6. Update `apiBase` in `docs/assets/config.js` to that URL and bump the `?v=`
   query strings in `docs/index.html` / `docs/guide.html`.

## Notes

- Free Hobby limits: 60s max function duration, 100 GB bandwidth/month,
  1,000,000 function invocations/month.
- Edge Neural voices are unofficial (Microsoft Edge read-aloud service via the
  open-source `edge-tts` client).
- `/api/tts` caches up to 16 recent audio results in memory while warm.
