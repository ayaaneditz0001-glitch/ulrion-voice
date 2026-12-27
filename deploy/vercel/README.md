# Deploying the Edge Neural backend on Vercel (free, no credit card)

Vercel Hobby is free, needs no credit card, has no idle sleep, and provides a
stable `*.vercel.app` HTTPS URL. This repo already contains the serverless
backend:

- `api/index.py` — FastAPI endpoint (`/health`, `/api/voices`, `/api/tts`) using
  `edge-tts` (309 Microsoft Edge Neural voices)
- `api/voices.json` — the baked voice catalogue
- `requirements.txt` — Python dependencies
- `vercel.json` — routes all requests to the function, max 60s runtime

Kokoro voices stay available on the website via the **In-browser AI** engine.

## Deploy steps

1. Go to https://vercel.com/signup and click **Continue with GitHub** (free, no card).
2. In the Vercel dashboard click **Add New → Project**.
3. Import the **`ayaaneditz0001-glitch/ulrion-voice`** repository.
4. Leave all settings at their defaults (Framework Preset: **Other**,
   Root Directory: `./`). Click **Deploy**.
5. When the deployment finishes, your backend URL is shown, e.g.:

   ```
   https://ulrion-voice.vercel.app
   ```

6. Verify the health endpoint:

   ```
   https://ulrion-voice.vercel.app/health
   ```

   It should return JSON with `"ready":true` and `"voice_count":309`.
7. Update `apiBase` in `docs/assets/config.js` to that URL (and bump the
   `?v=` query string in `docs/index.html` / `docs/guide.html` so browsers load
   the new config).

## Notes

- Free Hobby limits: 60s max function duration, 100 GB bandwidth/month,
  1,000,000 function invocations/month — more than enough.
- Edge Neural voices are unofficial (Microsoft Edge read-aloud service via the
  open-source `edge-tts` client).
- The function caches up to 16 recent audio results in memory while warm.
