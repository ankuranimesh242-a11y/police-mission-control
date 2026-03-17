# PROJECT_INDEX

## Services / ports
- UI (Vite): `3002`
- Handsfree companion (FastAPI): `3003`

## Local URLs
- UI: `http://127.0.0.1:3002/police-mission-control/`
- Companion API root: `http://127.0.0.1:3003`

## Tailscale URLs
- UI: `https://sigge-g771jw.tail047146.ts.net/police-mission-control/`
- Companion API (same-origin path): `https://sigge-g771jw.tail047146.ts.net/police-api`

## Handsfree endpoints
- Canonical prefix for frontend/Tailscale: `/police-api/handsfree/*`
- `GET /handsfree/status` → current status payload (includes `startPhrase`, `endPhrase`)
- `POST /handsfree/start` → start local-server mic mode (`sounddevice` + `faster-whisper`)
- `POST /handsfree/stop` → stop local-server mic mode
- `GET /handsfree/events` → SSE status stream
- `GET /handsfree/config` → phrase config `{ startPhrase, endPhrase }`
- `PUT /handsfree/config` → update phrase config
- `POST /handsfree/browser/start` → start browser Google-STT handsfree session
- `POST /handsfree/browser/process` with either:
  - text fallback: `{ text, ts? }`
  - audio chunk: `{ audioBase64 | audio_chunk_base64, mimeType?, sampleRateHz?, ts? }`
- `POST /handsfree/browser/stop` → stop browser Google-STT handsfree session

## Translator endpoints (backend routes)
- `GET /translator/devices` → list available input devices on API host (debug/fallback)
- `POST /translator/browser/start` → start browser-mic translator session (preferred path)
- `POST /translator/browser/process` with either:
  - text mode: `{ text, ts? }`
  - audio mode: `{ audioBase64 | audio_chunk_base64, mimeType?, encoding?, sampleRateHz?, languageHints?, language_hints?, languageCodes?, language_codes?, language?, ts?, finalize? }`
  - `finalize: true` supported for one-shot full-recording processing (Demo mode)
  → detects language, translates hi/ar, publishes SSE segment, and persists session data exactly like text mode
- `POST /translator/browser/stop` → finalize browser session files (`segments.jsonl`, transcript, foreign segments)
- `GET /translator/status` → current translator status/session metadata
- `GET /translator/events` → SSE stream (`translator_status`, `translator_segment`)
- `GET /translator/sessions/latest` → fetch latest saved transcript + foreign text for in-UI viewer
- `DELETE /translator/sessions/latest` → delete latest saved transcript session from disk
- `GET /translator/download/latest/transcript` → download finalized transcript txt
- `GET /translator/download/latest/foreign` → download finalized foreign-language segments txt

## Frontend API convention (important for Tailscale path-prefix deployments)
- AIDA is served under `/police-mission-control/`; avoid root-absolute translator calls like `/translator/*` from the frontend.
- Use same-origin `/police-api/translator/*` for translator fetches + SSE + download links.
- Canonical prefixes are: UI `/police-mission-control`, API `/police-api`.
- Local dev keeps parity through Vite proxy (`/police-api` → `127.0.0.1:3003`, with prefix rewrite).

## Persistence paths
- Scenario config (officers/cars/paths): `~/.config/police-mission-control/scenario.json`
- Handsfree config (start/end phrase): `handsfree_companion/.handsfree.config.json`
- Translator outputs: `handsfree_companion/state/translator/<session_id>/`
- Translator latest pointer: `handsfree_companion/state/translator/latest_session.json`

## Prototype notes (Wizard-of-Oz acceptable)
- **Reused Handsfree browser ingress pattern:** browser mic permission + Web Speech capture loop in frontend (phone/iPhone Chrome compatible path).
- **Adapted pieces:** instead of handsfree wake-phrase toggling, translator streams recognized utterances to `/translator/browser/process` for language ID + translation.
- **Google STT v2 integration:** backend transcribes base64 audio chunks with `google-cloud-speech` using service-account ADC (`GOOGLE_APPLICATION_CREDENTIALS`) by default. API-key mode is opt-in and may fail on IAM-gated recognize calls.
- Language ID is intentionally heuristic/prototype-grade (script + token hints); acceptable for demo.
- Hindi/Arabic translation now uses Google Cloud Translation API v3 (primary) with ADC/service-account auth.
- MyMemory remains only as emergency fallback if Google Translation is unavailable.
- Translation API requires Cloud Translation enabled + service account role **Cloud Translation API User** (`roles/cloudtranslate.user`).
- Env for translation: `GOOGLE_APPLICATION_CREDENTIALS`, `GOOGLE_CLOUD_PROJECT`, optional `GOOGLE_CLOUD_TRANSLATE_LOCATION` (default `global`).
- Diarization intentionally omitted (explicitly out of scope for this prototype).
- Browser limitation: speech recognition availability/quality depends on client browser/runtime; non-supporting browsers require fallback path.

## Browser audio chunk expectations (translator + handsfree browser process)
- **Required realtime format:** raw PCM16 little-endian mono at `16000` Hz.
- Frontend capture uses WebAudio (`ScriptProcessorNode`) and downsampling to 16kHz.
- Payload for sliding windows (~1200ms with 300ms step, overlapping):
  - `audioBase64` / `audio_chunk_base64`
  - `encoding: LINEAR16`
  - `sampleRateHz: 16000`
  - `mimeType: audio/l16`
- Error behavior (both `/translator/browser/process` and `/handsfree/browser/process`):
  - invalid/missing payload or bad audio bytes → HTTP `400`
  - provider/auth/runtime failures → HTTP `503`

## Browser mic capture flow (current)
- `/translator/browser/start` and `/handsfree/browser/start` initialize browser sessions.
- Frontend continuously streams PCM16 chunks to `/translator/browser/process` and `/handsfree/browser/process`.
- `/translator/browser/stop` writes `segments.jsonl`, transcript, foreign segment files under session directory and updates `latest_session.json`.
- Handsfree phrase defaults: start `p2`, stop `p22`.

## Frontend STT language hint env vars
- Translator default language hints: `VITE_TRANSLATOR_STT_LANGUAGE_HINTS=en-US,hi-IN,ar-SA`
  - Sent on every translator PCM chunk using all supported aliases (`languageHints`, `language_hints`, `languageCodes`, `language_codes`) plus primary `language`.
- Handsfree default language hints: `VITE_HANDSFREE_STT_LANGUAGE_HINTS=en-US`

## Handsfree behavior audit (current)
- **What happens on Start**
  - Frontend `useHandsfreeDemo.start()` loads current phrase config/status, then branches by capture mode:
    - `web-speech` (default): starts browser `SpeechRecognition` loop locally and drives trigger detection client-side.
    - `google-stt`: starts backend browser session (`POST /handsfree/browser/start`) then streams PCM16 chunks to backend `/handsfree/browser/process`.
  - Backend updates handsfree state and emits SSE updates on `/handsfree/events`.
- **Where Web Speech API is used**
  - `src/hooks/useHandsfreeDemo.ts`
  - Uses `window.SpeechRecognition || window.webkitSpeechRecognition` when `VITE_HANDSFREE_CAPTURE_MODE` resolves to `web-speech`.
- **Where Google STT is used**
  - Backend: `handsfree_companion/google_stt_engine.py` and browser-ingress endpoints in `handsfree_companion/server.py` (`/handsfree/browser/start|process|stop`).
  - Frontend Google capture/streaming path is implemented in `src/hooks/useHandsfreeDemo.ts` and only active when `VITE_HANDSFREE_CAPTURE_MODE=google-stt`.
- **Where phrase config is stored + Save method/path**
  - Stored on backend at `handsfree_companion/.handsfree.config.json`.
  - Saved via `PUT /handsfree/config` (or canonical `/police-api/handsfree/config`) with `{ startPhrase, endPhrase }`.
- **Current default capture mode**
  - `web-speech` (from `VITE_HANDSFREE_CAPTURE_MODE`, defaulting to `web-speech` when env var is unset).

## Phrase propagation behavior
- Phrase edits are persisted via `PUT /handsfree/config` and drive backend trigger detection in Google STT mode.
- **Handsfree default is back to Web Speech** (`VITE_HANDSFREE_CAPTURE_MODE` now defaults to `web-speech`).
- Web Speech reads saved phrase config (no hardcoded phrase constants), so START/END phrase edits propagate directly into live browser phrase detection.
- Google STT handsfree path remains available only when explicitly enabled with `VITE_HANDSFREE_CAPTURE_MODE=google-stt`.

## Translator mode UX (localStorage)
- Translator has two modes:
  - `Demo (Clean)` (**default**)
  - `Live (Advanced)`
- Selected mode is persisted in `localStorage` (`translator.mode.v1`).
- Demo mode hides advanced dials and records continuously until STOP, then sends one-shot finalize processing (`finalize: true`) for a single clean transcript+translation block.
- Live mode keeps realtime chunk pipeline and exposes advanced controls.

## Translator advanced anti-spam dials (localStorage)
- UI section: **Translator → Advanced** (shown only in Live mode; persisted in `localStorage`).
- Defaults:
  - `windowMs`: **2000**
  - `stepMs`: **500**
  - `silenceMs`: **900**
  - `minChars`: **20**
  - `translateOnStopOnly`: **false**
- Behavior:
  - Audio chunks are transcribed continuously (`transcribeOnly` mode), but translation segment submission is buffered.
  - Buffered text is submitted to `/translator/browser/process` only after `silenceMs` (or on STOP), with `minChars` threshold unless forced on STOP.
  - **Live-mode recommended defaults:** `windowMs=2000`, `stepMs=500`, `silenceMs=900`, `minChars=20`, `translateOnStopOnly=false`.
  - Sliding-window overlap (`windowMs > stepMs`) naturally causes repeated phrases unless dedup is enabled.
  - Frontend dedup now normalizes text (lowercase/trim/collapsed whitespace), trims suffix/prefix overlap, and drops high-overlap duplicates (>70%) for transcript + translation.
  - Dedup buffering is tracked per language to avoid language-switch corruption (e.g., English ↔ Hindi/Arabic).
  - Same-language consecutive UI feed rows are merged client-side to reduce visual micro-segmentation.

## PUT /handsfree/config auth behavior
- `PUT /handsfree/config` accepts updates only from localhost or Tailscale client IPs in `100.64.0.0/10`.
- Other remote sources receive `401 Unauthorized`.
- No `X-Handsfree-Key` header or `HANDSFREE_CONFIG_KEY` env var is used.

## Translator browser support matrix (current implementation)
- **Chrome Desktop (Chromium)**: ✅ Full flow expected (Web Speech API + browser mic + translator SSE).
- **Chrome Android**: ✅ Full flow expected where `SpeechRecognition`/`webkitSpeechRecognition` is exposed.
- **Chrome on iOS / iPhone (WebKit under the hood)**: ⚠️ Often no SpeechRecognition API; app now falls back to **manual segment mode** after session start.
- **Safari iOS/macOS**: ⚠️ Not a guaranteed Web Speech recognition target for this implementation; use manual mode if speech API is missing.
- **Any browser without Web Speech API**: ✅ Session still usable through manual segment submission (no dead-end start failure).

## Handsfree Google STT troubleshooting
- Preferred auth path (v2): **service-account ADC (primary)**, not gcloud-user ADC and not API key.
  - Export service-account env on backend host:
    - `export GOOGLE_APPLICATION_CREDENTIALS=~/.config/police-mission-control/glossy-cipher-489814-k7-318b10707991.json`
    - `export GOOGLE_CLOUD_PROJECT=glossy-cipher-489814-k7`
  - Start/restart backend in same shell (example, **venv python only**):
    - `GOOGLE_APPLICATION_CREDENTIALS=~/.config/police-mission-control/glossy-cipher-489814-k7-318b10707991.json GOOGLE_CLOUD_PROJECT=glossy-cipher-489814-k7 GOOGLE_CLOUD_SPEECH_AUTH_MODE=adc handsfree_companion/.venv/bin/python -m uvicorn handsfree_companion.server:app --host 127.0.0.1 --port 3003`
  - User OAuth ADC via `gcloud auth application-default login` is optional fallback only.
- Optional explicit API-key mode: set `GOOGLE_CLOUD_SPEECH_AUTH_MODE=api_key` (only if you intentionally want to test key mode).
- If `/handsfree/browser/process` returns `503` + `auth_unavailable`:
  - ADC is missing/expired, or `GOOGLE_CLOUD_PROJECT` is missing.

## Translation provider auth/env (Google Cloud Translation v3)
- Required runtime env (same backend process on :3003):
  - `GOOGLE_APPLICATION_CREDENTIALS` (service account JSON path)
  - `GOOGLE_CLOUD_PROJECT` (project id used in `projects/<id>/locations/global`)
- Optional:
  - `GOOGLE_CLOUD_TRANSLATE_LOCATION` (default: `global`)
- IAM role required for service account:
  - `roles/cloudtranslate.user` (or broader role including `cloudtranslate.generalModels.predict`)
- Fallback behavior:
  - On Google Translation failure, backend attempts MyMemory fallback; if that also fails, `segment.translation` is `null` and `translation_error` is included.
- If it returns `403 CONSUMER_INVALID` / `IAM_PERMISSION_DENIED`, verify all of:
  - Speech-to-Text API enabled in the same project.
  - Billing enabled for that project.
  - Active identity (ADC user/service account) has Speech permissions.
  - Recognizer path project (`projects/<id>/.../recognizers/_`) matches the billing-enabled project.
- In explicit API-key mode, backend will log warning and fall back to ADC if recognize calls fail with auth/IAM errors.

## Deployment note: root-path vs prefixed routes
- Backend now exposes explicit canonical routes under `/police-api/*`.
- If uvicorn is started with `--root-path /police-api` **and** callers also hit `/police-api/*`, you can end up with confusing double-prefix behavior in some setups.
- Recommended here: run uvicorn **without** `--root-path` and rely on route prefixes + proxy path mapping.
- Recommended command (always use project venv python):
  - `handsfree_companion/.venv/bin/python -m uvicorn handsfree_companion.server:app --host 127.0.0.1 --port 3003`
  - (shortcut reminder): `handsfree_companion/.venv/bin/python -m uvicorn ...`
- Startup preflight **hard-fails** if you start with system python or if local-mic deps are missing.
  - Required deps: `sounddevice`, `numpy`, `faster_whisper`
- Dependency installs should always use project venv pip:
  - `handsfree_companion/.venv/bin/pip install -r handsfree_companion/requirements.txt`
  - `handsfree_companion/.venv/bin/pip install <package>`


## STT runtime status endpoint (UI health indicator)
- `GET /police-api/stt/status` (canonical)
- `GET /stt/status` (compat)
- Response fields:
  - `stt_provider` (`google_speech_v2`)
  - `auth_mode` (`adc` by default)
  - `project_id` (`GOOGLE_CLOUD_PROJECT` or `null`)
  - `credentials_source` (`adc+service_account_json` or `gcloud_adc`)
  - `last_stt_error` (latest structured STT error or `null`)
  - `ok` (boolean)
  - `message` (human-readable status)

## Canonical API restart command (always include STT env vars)
```bash
GOOGLE_APPLICATION_CREDENTIALS=~/.config/police-mission-control/glossy-cipher-489814-k7-318b10707991.json \
GOOGLE_CLOUD_PROJECT=glossy-cipher-489814-k7 \
GOOGLE_CLOUD_SPEECH_AUTH_MODE=adc \
handsfree_companion/.venv/bin/python -m uvicorn handsfree_companion.server:app --host 127.0.0.1 --port 3003
```

## Fresh install checklist
1. Place service account JSON at:
   - `~/.config/police-mission-control/glossy-cipher-489814-k7-318b10707991.json`
2. Set required env vars:
   - `GOOGLE_APPLICATION_CREDENTIALS`
   - `GOOGLE_CLOUD_PROJECT`
   - `GOOGLE_CLOUD_SPEECH_AUTH_MODE=adc`
3. Start API with project venv python (command above).
4. Start UI:
   - `npm run dev -- --host 127.0.0.1 --port 3002`
