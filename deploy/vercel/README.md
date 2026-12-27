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

## Locking the cloud server

The backend no longer allows anonymous use, even if someone discovers the URL:

- `GET /api/voices` and `POST /api/tts` require a valid Firebase ID token
  (`Authorization: Bearer <idToken>`). The site sends it automatically for
  signed-in users.
- Browser requests from other origins are rejected; only
  `https://ayaaneditz0001-glitch.github.io` and localhost dev are allowed.
- Simple per-account rate limit: 30 synthesis requests per minute.

Optional Vercel environment variables (**Settings -> Environment Variables**,
redeploy after adding/changing them):

| Variable | Purpose |
| --- | --- |
| `ALLOWED_EMAILS` | Comma-separated emails allowed to use the cloud server, e.g. `you@gmail.com`. If set, every other account gets HTTP 403. |
| `ALLOWED_UIDS` | Same as above, using Firebase UIDs. |
| `RATE_LIMIT_PER_MINUTE` | Per-account synthesis limit (default `30`; `0` disables). |
| `FIREBASE_API_KEY` | Firebase web API key used to verify ID tokens (defaults to the Ulrion Voice project key already in `docs/assets/config.js`). |
| `ALLOWED_ORIGINS` | Comma-separated origins allowed to call the API (default `https://ayaaneditz0001-glitch.github.io`; `*` disables the origin check). |
| `REQUIRE_FIREBASE_AUTH` | Set to `0` only for local testing to disable sign-in enforcement (not recommended). |
| `API_KEY` | Legacy static key mode; when set, requests with matching `X-API-Key` skip Firebase token checks. |

`GET /health` stays public and returns only basic status/voice counts so the
site's status pill can show whether the server is reachable before sign-in.
