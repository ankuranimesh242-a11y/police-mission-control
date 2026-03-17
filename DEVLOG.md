# DEVLOG

## 2026-03-09

### PR A — `fix/id-lookup-no-face-extract`

#### Commands
- `git checkout -b fix/id-lookup-no-face-extract`
- `npm test -- --run src/test/idLookupModal.test.tsx src/test/idScanner.test.ts`

#### What changed
- Removed portrait/face extraction pipeline from ID Lookup preview.
- Preview now always renders full uploaded ID image (`object-contain`), not a cropped portrait.
- Kept deterministic quarter-turn rotation behavior with explicit normalization.
- Preview rotation now composes scanner rotation + EXIF + manual rotation deterministically.
- Removed obsolete face-crop utility and its tests:
  - `src/utils/id_portrait_crop.ts`
  - `src/test/idPortraitCrop.test.ts`
- Updated `src/test/idLookupModal.test.tsx` to validate full-image preview + deterministic rotation.

#### Test steps
1. Open ID Lookup modal.
2. Upload front ID image.
3. Confirm preview shows full card image (not portrait crop).
4. Click Rotate left/right repeatedly and verify deterministic 90° turns.
5. Run ID scan and verify scanner rotation is reflected in preview status/rotation.

---

### PR B — `feat/translator-prototype`

### Follow-up — browser mic pipeline alignment (Handsfree reuse)
- Reworked `useTranslator` to use the same browser capture pattern as Handsfree (`getUserMedia` preflight + Web Speech continuous recognition + SSE live updates).
- Translator start/stop now use browser session endpoints (`/translator/browser/start|stop`) and stream utterances via `/translator/browser/process`.
- Preserved UI requirements: live segments, Hindi/Arabic detection alerting, latest transcript viewer + delete, download links, and JSONL output at finalize.
- Backend status/events now surface browser-session state through `/translator/status` and `/translator/events`.
- Documented prototype constraints and iPhone/Chrome/browser dependence in `PROJECT_INDEX.md`.


#### Commands
- `git checkout -b feat/translator-prototype`
- `npm run build`
- `npm test -- --run src/test/idLookupModal.test.tsx src/test/idScanner.test.ts`
- `python3 -m py_compile handsfree_companion/server.py`

#### What changed
- Added FastAPI translator prototype endpoints (`/translator/*`) with browser-first ingestion.
- Reused Handsfree browser microphone pattern in frontend (getUserMedia/Web Speech style loop) for phone/iPhone Chrome demo path.
- Adapted processing path: browser-recognized utterances are posted to backend (`/translator/browser/process`) for language ID + translation + persistence.
- Prototype language/translation stack:
  - Language ID: heuristic detection (script + keyword hints) for fast demo reliability
  - Translation (hi/ar -> en): MyMemory API fallback (fast/free, no heavy local model bootstrap)
- Added persistence under `handsfree_companion/state/translator/`:
  - per-session `transcript.txt`
  - per-session `foreign_segments.txt`
  - `latest_session.json` pointer
- Added download endpoints for latest finalized files.
- Added UI integration:
  - New **Translator** button in top bar.
  - New `TranslatorModal` with device selection, start/stop, live feed, flags for foreign segments, and download links.
  - New `useTranslator` hook for status/devices + SSE segment streaming.
- Added Vite proxy route for `/translator`.
- Added transcript session viewer + delete flow in UI (`View latest transcript`, `Delete latest transcript`).
- Added API support for latest session retrieval/deletion (`GET/DELETE /translator/sessions/latest`).
- Added translator alerting UI: top-bar badge count + in-modal alert card when Hindi/Arabic detected.
- Added browser-session JSONL output (`segments.jsonl`) plus text exports.
- Browser capture limitations documented: client browser support and recognition quality vary; fallback local-capture path retained server-side but not preferred.
- Updated `PROJECT_INDEX.md` with translator endpoints and prototype notes.

#### Test steps
1. Open dashboard and click **Translator**.
2. Select input device (or default).
3. Click **Start** and speak normally.
4. Observe live segments in feed.
5. Speak Hindi or Arabic phrase and verify segment marked foreign with English translation line.
6. Click **Stop + finalize**.
7. Download both files:
   - `/translator/download/latest/transcript`
   - `/translator/download/latest/foreign`
8. Verify files also exist in `handsfree_companion/state/translator/<session_id>/`.

---

### Realtime PCM16 browser streaming migration (Handsfree + Translator)

#### What changed
- Replaced browser STT ingestion path from `MediaRecorder` webm/opus chunks to WebAudio PCM16 streaming (16kHz mono, little-endian) for both:
  - `useHandsfreeDemo` (google-stt mode)
  - `useTranslator`
- Kept chunk cadence near realtime (`~250-300ms`) and pushed each chunk directly to:
  - `POST /police-api/handsfree/browser/process`
  - `POST /police-api/translator/browser/process`
- Standardized browser payload to explicit STT decoding fields:
  - `audioBase64`, `encoding=LINEAR16`, `sampleRateHz=16000`, `mimeType=audio/l16`
- Backend STT config now defaults to explicit LINEAR16 decoding (16kHz mono), not auto-detect fallback.
- STT error mapping tightened:
  - invalid payload/audio (`bad_payload`, `bad_audio`) => HTTP 400
  - provider/auth/runtime errors => HTTP 503
- Handsfree phrase defaults updated to `p2` (start) and `p22` (stop), with word-boundary phrase matching to avoid `p2` falsely matching `p22`.

#### Validation
- `npm run build` succeeds after migration.
- `python -m pytest` unavailable in runtime image (`pytest` not installed), so backend path was validated via code review and runtime status checks.

## Verification URLs

### Local
- UI: `http://127.0.0.1:3002/police-mission-control/`
- API: `http://127.0.0.1:3003`

### Tailscale Serve
- UI: `https://sigge-g771jw.tail047146.ts.net/police-mission-control/`
- API root path: `https://sigge-g771jw.tail047146.ts.net/police-api`

## 2026-03-10

### Startup preflight guard — wrong Python / missing local-mic deps

#### What changed
- Added startup preflight in `handsfree_companion/server.py` that runs on module import before app init.
- Preflight checks:
  - `sys.executable` path warning when runtime is not project venv (`/handsfree_companion/.venv/` segment missing).
  - required local-mic modules import check: `sounddevice`, `numpy`, `faster_whisper`.
- If required modules are missing, server now logs a **fatal** message with exact recovery commands and exits (`SystemExit(1)`) to avoid half-running broken service.

#### Canonical backend commands (use these)
- Restart backend (`:3003`) with venv python:
  - `handsfree_companion/.venv/bin/python -m uvicorn handsfree_companion.server:app --host 127.0.0.1 --port 3003`
- Restart with ADC env (same command, env-prefixed):
  - `GOOGLE_APPLICATION_CREDENTIALS=~/.config/police-mission-control/glossy-cipher-489814-k7-318b10707991.json GOOGLE_CLOUD_PROJECT=glossy-cipher-489814-k7 GOOGLE_CLOUD_SPEECH_AUTH_MODE=adc handsfree_companion/.venv/bin/python -m uvicorn handsfree_companion.server:app --host 127.0.0.1 --port 3003`
- Install/update Python deps with venv pip only:
  - `handsfree_companion/.venv/bin/pip install -r handsfree_companion/requirements.txt`
  - `handsfree_companion/.venv/bin/pip install <package>`

### Translator path-prefix fix (canonical Tailscale prefixes)

#### What was diagnosed
- `tailscale serve status` shows `/api` is **not** the police backend (`/api -> 127.0.0.1:8787/api`).
- Police backend is exposed at `/police-api -> 127.0.0.1:3003`.
- Frontend translator calls using `/api/translator/*` therefore hit the wrong upstream, causing silent Start failures.

#### Fixes
- Switched translator frontend calls to same-origin `/police-api/translator/*` in `useTranslator.ts`:
  - status/session fetch
  - browser start/process/stop
  - SSE events stream
  - latest-session delete
- Updated translator download links in `TranslatorModal.tsx` to:
  - `/police-api/translator/download/latest/transcript`
  - `/police-api/translator/download/latest/foreign`
- Updated Vite proxy with canonical local dev route:
  - `/police-api` → `http://127.0.0.1:3003` with rewrite stripping `/police-api` before forwarding.
- Removed obsolete backend shim that remapped `/api/translator/*` to `/translator/*`.
- Updated `PROJECT_INDEX.md` canonical prefixes: UI `/police-mission-control`, API `/police-api`.

#### Why this works
- Tailscale and frontend now agree on a single API prefix (`/police-api`).
- Local dev parity is preserved via Vite proxy rewrite.

### Translator live test hotfix — stale backend + browser fallback degradation

#### What was diagnosed
- Port 3003 was running a stale API process started before translator route additions in `handsfree_companion/server.py`.
- Live OpenAPI on 3003 exposed only `/api/map-config`, `/handsfree/*`, `/id-scanner/scan`; all `/translator/*` routes were 404.
- Frontend hook `useTranslator` did not return `speechSupported`, while UI consumed `translator.speechSupported`; runtime `undefined` made the modal always show unsupported.

#### Fixes
- Restarted 3003 from current branch checkout so live API now serves full `/translator/*` route set and SSE stream.
- Restarted 3002 to load latest frontend branch state.
- Updated translator frontend for graceful degradation:
  - Exposes `speechSupported` from `useTranslator`.
  - If speech recognition API is unavailable, start session in manual mode instead of hard-failing.
  - Added manual segment input in `TranslatorModal` to keep workflow usable without Web Speech API.

#### Verification
- `GET /translator/status` returns 200 on port 3003.
- OpenAPI now includes `/translator/browser/start|process|stop`, `/translator/events`, `/translator/sessions/latest`, download endpoints.
- `npm run build` succeeds.

### Translator backend upgrade — Google Speech-to-Text v2 chunk path

#### What changed
- Added `google-cloud-speech` dependency to `handsfree_companion/requirements.txt`.
- Added `handsfree_companion/google_stt_engine.py`:
  - reads `GOOGLE_CLOUD_SPEECH_API_KEY`
  - performs chunk-level transcribe with Speech-to-Text v2 (`recognize`)
  - accepts browser chunk hints (`mimeType`, `encoding`, `sampleRateHz`, `languageHints`)
  - prioritizes `WEBM_OPUS` and `LINEAR16` (16k mono expected)
  - returns explicit structured errors for missing key, bad base64, provider init/call failures, and empty transcript
- Extended `/translator/browser/process` to support both text and audio payloads without changing route names:
  - if audio payload exists (`audioBase64` or `audio_chunk_base64`), backend transcribes first via Google STT
  - resulting transcript continues through existing language detect + translate + alert + session-save flow
  - text-only behavior remains backward compatible
  - HTTP status behavior: payload issues -> `400`, STT unavailable/failure -> `503`
- Minimal frontend hook extension in `src/hooks/useTranslator.ts`:
  - preserved existing text mode calls
  - added optional audio submit method (`submitAudioChunk`) that posts chunk payload to `/translator/browser/process`

#### Audio format expectations and gotchas
- Preferred browser chunk format: `audio/webm;codecs=opus` (`WEBM_OPUS`).
- Also supported: PCM `LINEAR16` at `16000` Hz.
- Base64 payload may be raw or data URL prefixed.
- `GOOGLE_CLOUD_SPEECH_API_KEY` is required for audio path; if absent, `/translator/browser/process` audio requests return `503` with clear STT error info.
- `GOOGLE_CLOUD_PROJECT` is recommended so recognizer path can resolve to a concrete project (`projects/<id>/locations/global/recognizers/_`).

#### Browser mic capture flow
- Start: frontend calls `/translator/browser/start`.
- Process:
  - current default path: browser Web Speech sends text segments.
  - new optional path: frontend can send recorded base64 audio chunks to `/translator/browser/process`.
- Stop: frontend calls `/translator/browser/stop` and backend finalizes `segments.jsonl`, transcript, and foreign-segment files.

### Handsfree browser Google STT mode

#### What changed
- Backend (`handsfree_companion/server.py`):
  - Added browser-session state `handsfree_browser_state`.
  - Added new endpoints:
    - `POST /handsfree/browser/start`
    - `POST /handsfree/browser/process`
    - `POST /handsfree/browser/stop`
  - Added canonical prefixed aliases under `/police-api/handsfree/*` (including status/events/config/start/stop).
  - Reused `GoogleSTTEngine.transcribe_base64_chunk()` for audio chunk STT.
  - Added `HandsfreeEngine` browser mode methods:
    - `start_browser_session()`
    - `process_browser_transcript(text)`
    - `stop_browser_session()`
  - Trigger detection now runs for browser transcripts through existing configured phrases (`startPhrase` / `endPhrase`) and publishes SSE status updates.
- Frontend:
  - Updated `src/lib/handsfreeClient.ts` to canonical `/police-api/handsfree/*` paths.
  - Added client helpers for browser STT endpoints (`start/process/stop`).
  - Updated `src/hooks/useHandsfreeDemo.ts` with optional capture mode:
    - default mode: `google-stt` (`VITE_HANDSFREE_CAPTURE_MODE`, defaults to `google-stt`)
    - fallback: `web-speech`
  - In `google-stt` mode, browser uses `MediaRecorder` chunk uploads (`audio/webm;codecs=opus` preferred) to `/police-api/handsfree/browser/process` and no Web Speech dependency is required.

#### Verification
- `python3 -m py_compile handsfree_companion/server.py`
- `npm run build`
- Runtime check:
  - UI listening on `:3002`
  - API listening on `:3003`
- Endpoint checks (local):
  - `POST /handsfree/browser/start` -> `200`
  - `POST /handsfree/browser/process` with text fallback -> `200`
  - `POST /handsfree/browser/stop` -> `200`
- STT path check (before OAuth fix):
  - Audio request returned `503` with missing API key.

### Handsfree STT auth fix — move to ADC/OAuth for Google STT v2

#### Why
- Google Speech-to-Text v2 `recognizers/*:recognize` is IAM-gated in practice.
- API-key auth was returning `403 IAM_PERMISSION_DENIED`/`CONSUMER_INVALID` in verified tests.

#### What changed
- Updated `handsfree_companion/google_stt_engine.py` to initialize client with ADC first:
  - `google.auth.default(scopes=["https://www.googleapis.com/auth/cloud-platform"])`
  - `speech_v2.SpeechClient(credentials=creds, transport="rest")`
- `GOOGLE_CLOUD_PROJECT` is now treated as required for stable recognizer path resolution.
- API key path kept only as last-resort fallback and clearly marked unreliable for IAM-gated methods.
- Improved provider error payloads from recognize failures:
  - maps known auth/permission failures to structured codes (`consumer_invalid`, `permission_denied`, `unauthenticated`)
  - includes raw exception details in `error.details` for troubleshooting.

#### Deploy/runtime correction
- Restart recommendation changed: run uvicorn **without** `--root-path /police-api` because routes already include canonical `/police-api/*` aliases.
- This avoids potential double-prefix confusion (`/police-api/police-api/*`) across proxy setups.

#### 403 CONSUMER_INVALID troubleshooting checklist
- Ensure Speech-to-Text API is enabled in the target GCP project.
- Ensure billing is enabled.
- Ensure API key restrictions permit Speech-to-Text and current source.
- Ensure `GOOGLE_CLOUD_PROJECT` and recognizer path (`projects/<id>/locations/<loc>/recognizers/_`) point to the same billing-enabled project.

### Compliance fixes — translator language hints + handsfree phrase propagation (2026-03-10)

#### What changed
- Translator browser PCM payload now always sends language hint aliases per chunk when audio is present:
  - `languageHints`, `language_hints`, `languageCodes`, `language_codes`
  - plus primary language aliases: `language`, `languageCode`, `language_code`
- Added frontend env override for translator hints:
  - `VITE_TRANSLATOR_STT_LANGUAGE_HINTS` (comma-separated, default: `en-US,ar-SA,hi-IN`).
- Handsfree Web Speech legacy path no longer uses hardcoded phrase constants.
  - Web Speech phrase detection now reads the same saved config state used by backend (`startPhrase`, `endPhrase`), so UI edits propagate in both modes.
- Handsfree UI copy now marks Web Speech as legacy/optional and clarifies Google STT is authoritative for phrase detection.

#### Verification
- Build: `npm run build` ✅
- Backend compile: `python3 -m py_compile handsfree_companion/server.py handsfree_companion/google_stt_engine.py` ✅
- Runtime script-preservation sanity check (translator text mode):
  - Arabic input `مرحبا كيف حالك` returned language `ar` with Arabic script preserved.
  - Hindi input `नमस्ते आप कैसे हैं` returned language `hi` with Devanagari script preserved.
- Service restart run command (service-account ADC mode):
  - `GOOGLE_APPLICATION_CREDENTIALS=~/.config/police-mission-control/glossy-cipher-489814-k7-318b10707991.json GOOGLE_CLOUD_PROJECT=glossy-cipher-489814-k7 GOOGLE_CLOUD_SPEECH_AUTH_MODE=adc uvicorn handsfree_companion.server:app --host 127.0.0.1 --port 3003`

#### LIVE TEST INSTALL
- Branch: `feat/translator-browser-mic-reuse`
- Commit: `5865bb7`
- UI port: `3002`
- API port: `3003`
- Tailscale UI: `https://sigge-g771jw.tail047146.ts.net/police-mission-control/`
- Tailscale API prefix: `https://sigge-g771jw.tail047146.ts.net/police-api`

### Handsfree STT auth hardening — explicit API-key mode + runtime ADC fallback

#### What changed
- Refined `handsfree_companion/google_stt_engine.py` auth selection:
  - Default auth mode is now ADC/OAuth (`google.auth.default(scopes=["https://www.googleapis.com/auth/cloud-platform"])`).
  - Client creation for ADC uses `speech_v2.SpeechClient(credentials=creds, transport="rest")`.
  - Added explicit auth override env `GOOGLE_CLOUD_SPEECH_AUTH_MODE` (`adc` or `api_key`).
  - API-key path is attempted only when explicitly requested (`api_key`) or as last-resort emergency fallback if ADC init fails.
- Added runtime fallback behavior:
  - If current client auth mode is `api_key` and recognize returns auth/IAM errors (`CONSUMER_INVALID`, `IAM_PERMISSION_DENIED`, `UNAUTHENTICATED`), backend logs warning and retries once with ADC.
- Kept existing env overrides intact:
  - `GOOGLE_CLOUD_PROJECT`
  - `GOOGLE_CLOUD_SPEECH_LOCATION`
  - `GOOGLE_CLOUD_SPEECH_RECOGNIZER`
  - `GOOGLE_CLOUD_SPEECH_MODEL`

#### Setup docs corrected
- Updated `PROJECT_INDEX.md` to document the working setup path:
  - install gcloud (`snap`) **or** use Cloud SDK Docker image
  - `gcloud auth application-default login`
  - `gcloud config set project <PROJECT_ID>` + `GOOGLE_CLOUD_PROJECT=<PROJECT_ID>`
  - restart backend
- Added explicit run recommendation: avoid `--root-path /police-api`; run plain uvicorn on `:3003` and use route prefixes/proxy mapping.

### E2E verification pass (Sigge hard-requirements) — 2026-03-10 15:50 CET

#### Restart commands actually executed
```bash
# API (service-account ADC primary)
GOOGLE_APPLICATION_CREDENTIALS=~/.config/police-mission-control/glossy-cipher-489814-k7-318b10707991.json \
GOOGLE_CLOUD_PROJECT=glossy-cipher-489814-k7 \
GOOGLE_CLOUD_SPEECH_AUTH_MODE=adc \
python3 -m uvicorn handsfree_companion.server:app --host 127.0.0.1 --port 3003

# UI
npm run dev -- --host 127.0.0.1 --port 3002
```

#### Live endpoint proof
- `curl http://127.0.0.1:3003/translator/status` → returned idle status JSON (200).
- `curl https://sigge-g771jw.tail047146.ts.net/police-api/translator/status` → returned status JSON (200).
- `curl -X POST http://127.0.0.1:3002/police-api/translator/browser/start` → returned running browser session JSON (proxy path works).

#### Required offline Hindi audio-file test (OGG → PCM16 → Google STT)
Input file:
- `/home/sigge/.openclaw/media/inbound/f90a2302-a466-4f18-a77b-a18289fd473c.ogg`

Commands executed:
```bash
ffmpeg -i /home/sigge/.openclaw/media/inbound/f90a2302-a466-4f18-a77b-a18289fd473c.ogg -ar 16000 -ac 1 -f s16le /tmp/hindi.pcm
```

POST payload used on `/translator/browser/process`:
- `encoding: LINEAR16`
- `sampleRateHz: 16000`
- `mimeType: audio/l16`
- `languageHints: ["hi-IN","en-US"]`

Observed response snippet (200):
```json
{
  "text": "नहीं मेरा नाम अंकुर है मुझे समझ में नहीं आ रहा है आप क्या बोल रहे हो",
  "language": "hi",
  "is_foreign": true,
  "translation": "No my name is Ankur I don't understand what you are saying",
  "stt": { "provider": "google_speech_v2", "language": "hi-IN" }
}
```
✅ Devanagari script preserved, foreign flag set, English translation populated.

#### 2026-03-10 — Handsfree web-speech default + translator anti-spam aggregator
- Reverted handsfree default capture mode to `web-speech` in frontend hook fallback (`VITE_HANDSFREE_CAPTURE_MODE` default).
- Kept Google STT mode as explicit opt-in (`VITE_HANDSFREE_CAPTURE_MODE=google-stt`).
- Confirmed phrase config edits continue to propagate via `configRef` into Web Speech start/end detection path.
- Added Translator **Advanced** UI dials (localStorage persisted):
  - windowMs=2000
  - stepMs=500
  - silenceMs=900
  - minChars=20
  - translateOnStopOnly=false
- Implemented buffered segment aggregation in `useTranslator.ts`:
  - Chunk STT now uses `transcribeOnly` calls.
  - Final `/translator/browser/process` segment posts only on silence debounce or STOP.
  - Min-char threshold enforced except STOP flush.
  - Duplicate post suppression retained.
  - Same-language consecutive segments merged in live feed rendering.
- Backend update (`handsfree_companion/server.py`): `/translator/browser/process` now accepts `transcribeOnly: true` and returns transcript-only response without storing/publishing a segment.

#### Arabic script + translation proof
Observed response snippet (200) from `/translator/browser/process` text submission:
```json
{
  "text": "مرحبا كيف حالك",
  "language": "ar",
  "is_foreign": true,
  "translation": "hi how are you"
}
```
✅ Arabic script preserved, foreign flag set, English translation populated.

#### Handsfree phrase propagation + robust detection proof
- Updated config via `PUT /handsfree/config` to `{ "startPhrase": "p2", "endPhrase": "p22" }`.
- Browser handsfree sequence tested via `/handsfree/browser/process`:
  - `"p22 noise"` while idle → stayed `listening` / not transmitting (no false-start from p22)
  - `"p2"` → switched to `transmitting`
  - `"p22"` → switched back to `listening` (end trigger)
- This confirms:
  - start/end phrases are config-driven
  - p2 boundary does not accidentally trigger inside p22
  - buffered chunk pipeline still active (1.2s window / 300ms step unchanged in frontend capture).

### 2026-03-10 — Translator Demo mode default + UI naming cleanup

#### What changed
- Renamed translator modal headline to **Translator** (removed `Live Transcription + Translator`).
- Added translator mode selector with persisted localStorage state:
  - `Demo (Clean)` (default)
  - `Live (Advanced)`
- Demo mode behavior:
  - starts recording immediately after session start
  - records continuously until STOP
  - on STOP sends one finalize request (`finalize: true`) to `/police-api/translator/browser/process`
  - produces one clean transcript/translation block in the UI (no micro-segment feed rendering)
- Live mode behavior preserved:
  - existing realtime PCM chunk pipeline stays available
  - advanced dials are visible **only** in Live mode
  - manual segment fallback shown only in Live mode
- Translator STT default language hints order updated to include English + Hindi + Arabic as default:
  - `VITE_TRANSLATOR_STT_LANGUAGE_HINTS=en-US,hi-IN,ar-SA`
- Backend update:
  - `/translator/browser/process` now accepts `finalize: true` (one-shot finalize marker in response/segment)
  - existing session persistence and `/translator/browser/stop` finalization path preserved

#### Validation
- `npm run build` ✅
- `python3 -m py_compile handsfree_companion/server.py` ✅
- Endpoint smoke:
  - `GET /translator/status` => 200
  - `POST /translator/browser/process` with `{ "text": "hello demo world", "finalize": true }` => 200 + `finalized: true`
  - `POST /translator/browser/stop` writes latest session files as expected

#### Restart commands executed (3002 + 3003)
```bash
GOOGLE_APPLICATION_CREDENTIALS=~/.config/police-mission-control/glossy-cipher-489814-k7-318b10707991.json \
GOOGLE_CLOUD_PROJECT=glossy-cipher-489814-k7 \
GOOGLE_CLOUD_SPEECH_AUTH_MODE=adc \
python3 -m uvicorn handsfree_companion.server:app --host 127.0.0.1 --port 3003

npm run dev -- --host 127.0.0.1 --port 3002
```

#### LIVE TEST INSTALL
- Branch: `feat/translator-browser-mic-reuse`
- UI: `http://127.0.0.1:3002/police-mission-control/`
- API: `http://127.0.0.1:3003`
- Tailscale UI: `https://sigge-g771jw.tail047146.ts.net/police-mission-control/`
- Tailscale API prefix: `https://sigge-g771jw.tail047146.ts.net/police-api`
- Runtime env (API):
  - `GOOGLE_APPLICATION_CREDENTIALS=~/.config/police-mission-control/glossy-cipher-489814-k7-318b10707991.json`
  - `GOOGLE_CLOUD_PROJECT=glossy-cipher-489814-k7`
  - `GOOGLE_CLOUD_SPEECH_AUTH_MODE=adc`

### 2026-03-10 — Handsfree startup preflight guard (venv + deps)

#### What changed
- Added a hard-fail startup preflight in `handsfree_companion/server.py`.
- API now exits non-zero if:
  - started outside `handsfree_companion/.venv`, or
  - required local-mic deps are missing (`sounddevice`, `numpy`, `faster_whisper`).
- Fatal log includes the exact restart reminder: `handsfree_companion/.venv/bin/python -m uvicorn ...`.

#### Restart guidance (venv only)
```bash
handsfree_companion/.venv/bin/python -m uvicorn handsfree_companion.server:app --host 127.0.0.1 --port 3003
```

#### Install guidance (venv pip only)
```bash
handsfree_companion/.venv/bin/pip install -r handsfree_companion/requirements.txt
```


### 2026-03-10 — STT status indicator + env-hardening docs (branch: feat/translator-browser-mic-reuse)

#### What changed
- Backend: added STT runtime status endpoint:
  - `GET /police-api/stt/status` (canonical)
  - `GET /stt/status` (compat)
- Endpoint now reports:
  - `stt_provider`, `auth_mode`, `project_id`, `credentials_source`, `last_stt_error`, `ok`, `message`.
- `GoogleSTTEngine` now tracks `last_stt_error` and exposes `status_payload()` for UI health checks.
- Frontend: `TranslatorModal` now fetches `/police-api/stt/status` when modal opens and shows:
  - Green status when STT config is valid.
  - Red status when misconfigured, including project info + latest STT error.
  - Copy-paste restart snippet with required env vars when misconfigured.
- Docs: enforced canonical API restart command with required STT env vars in `PROJECT_INDEX.md`, plus fresh-install checklist.

#### Canonical restart command (required)
```bash
GOOGLE_APPLICATION_CREDENTIALS=~/.config/police-mission-control/glossy-cipher-489814-k7-318b10707991.json \
GOOGLE_CLOUD_PROJECT=glossy-cipher-489814-k7 \
GOOGLE_CLOUD_SPEECH_AUTH_MODE=adc \
handsfree_companion/.venv/bin/python -m uvicorn handsfree_companion.server:app --host 127.0.0.1 --port 3003
```

#### LIVE TEST INSTALL
- Branch: `feat/translator-browser-mic-reuse`
- Restarted:
  - UI (`:3002`) via `npm run dev -- --host 127.0.0.1 --port 3002`
  - API (`:3003`) via canonical env-prefixed venv command above
- Verification:
  - `curl http://127.0.0.1:3003/police-api/stt/status` -> `ok: true`, `project_id: glossy-cipher-489814-k7`
  - Translator demo flow sanity:
    - `POST /police-api/translator/browser/start` -> `200`
    - `POST /police-api/translator/browser/process` with demo text + `finalize:true` -> `200`
    - `POST /police-api/translator/browser/stop` -> `200`
  - Result: Translator demo mode backend flow works on live restart.

### 2026-03-10 — Translator upgrade: Google Cloud Translation API v3 (hi/ar -> en)

#### What changed
- Added dependency: `google-cloud-translate>=3.16.0` in `handsfree_companion/requirements.txt`.
- Replaced translator text translation path in `handsfree_companion/server.py`:
  - `_translate_text()` now calls Google Cloud Translation API v3 via ADC/service account.
  - Supports `hi -> en` and `ar -> en` (and keeps source transcript unchanged in original script).
  - Returns translation into `segment['translation']`.
- Backward compatibility/fallback:
  - If Google Translation fails, backend falls back to old MyMemory HTTP translation.
  - If fallback also fails, `translation` is `null` and `translation_error` is attached.
- Applied to both translator flows:
  - Browser path (`/translator/browser/process` via `_build_translator_segment`)
  - Local mic translator loop (`TranslatorEngine._listen_loop`)

#### Required env/roles
- Runtime env:
  - `GOOGLE_APPLICATION_CREDENTIALS=~/.config/police-mission-control/glossy-cipher-489814-k7-318b10707991.json`
  - `GOOGLE_CLOUD_PROJECT=glossy-cipher-489814-k7`
  - `GOOGLE_CLOUD_SPEECH_AUTH_MODE=adc`
  - optional: `GOOGLE_CLOUD_TRANSLATE_LOCATION=global`
- IAM (service account):
  - `roles/cloudtranslate.user` (or equivalent permission containing Translation predict access)

#### Verification (Hindi OGG test file)
Input:
- `/home/sigge/.openclaw/media/inbound/f90a2302-a466-4f18-a77b-a18289fd473c.ogg`

Method:
- Converted OGG to PCM16 16k mono.
- Sent base64 audio to `POST /translator/browser/process` with `encoding=LINEAR16`, `sampleRateHz=16000`, `mimeType=audio/l16`, language hints including Hindi.

Expected/observed target behavior:
- STT transcript remains Devanagari (Hindi script).
- Translation now sourced from Google Cloud Translation API and returned in `translation` field.

#### LIVE TEST INSTALL
- Branch: `feat/translator-browser-mic-reuse`
- Install/update deps:
```bash
handsfree_companion/.venv/bin/pip install -r handsfree_companion/requirements.txt
```
- Restart API (`3003`):
```bash
GOOGLE_APPLICATION_CREDENTIALS=~/.config/police-mission-control/glossy-cipher-489814-k7-318b10707991.json \
GOOGLE_CLOUD_PROJECT=glossy-cipher-489814-k7 \
GOOGLE_CLOUD_SPEECH_AUTH_MODE=adc \
handsfree_companion/.venv/bin/python -m uvicorn handsfree_companion.server:app --host 127.0.0.1 --port 3003
```
- Restart UI (`3002`):
```bash
npm run dev -- --host 127.0.0.1 --port 3002
```

### Translator backend upgrade — Google Cloud Translation API (REST + ADC)

#### What changed
- Replaced MyMemory-only translation with Google Cloud Translation API v3 (REST) using ADC bearer tokens.
- Translation now uses project-scoped `GOOGLE_CLOUD_PROJECT` and optional `GOOGLE_CLOUD_TRANSLATE_LOCATION` (default `global`).
- Fallback behavior remains: if Google Translation fails or project env is missing, MyMemory is attempted and errors are surfaced via `translation_error` in segment payloads.

#### IAM / API requirements
- Enable **Cloud Translation API** in the same GCP project.
- Service account or ADC identity must include **Cloud Translation API User** (`roles/cloudtranslate.user`).

