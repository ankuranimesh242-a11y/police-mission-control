# Police Mission Control — Reinstall Checklist (Demo)

This repo expects **three local services** plus **Tailscale Serve path routing**. If Tailscale paths are missing, the UI will often show JSON parse errors (because HTML gets returned from the wrong upstream).

## 1) Prereqs
- Node + npm installed
- Python venv for backend created (see repo docs)
- Tailscale installed + logged in
- Google STT service-account JSON present on host

## 2) Build
From repo root:

```bash
npm ci
npm run build

npm ci --prefix companion
npm run build --prefix companion
```

## 3) Run services (recommended: systemd --user)
### A) Backend API (:3003)
Service: `police-mission-control-api-3003.service`

Required env vars (example):
- `GOOGLE_APPLICATION_CREDENTIALS=$HOME/.config/police-mission-control/glossy-cipher-489814-k7-318b10707991.json`
- `GOOGLE_CLOUD_PROJECT=glossy-cipher-489814-k7`
- `GOOGLE_CLOUD_SPEECH_AUTH_MODE=adc`

### B) Mission Control static UI (:3002)
Service: `police-mission-control-3002.service`
- Serves `dist/` under `/police-mission-control/`

### C) AIDA Companion static UI (:3004)
Service: `baidge-companion.service`
- Serves `companion/dist/` under `/police-companion/`

## 4) Tailscale Serve mappings (CRITICAL)
If these are missing, endpoints like `/handsfree/status` and `/translator/status` will return HTML, causing UI failures.

```bash
tailscale serve reset

# Keep dashboard root
tailscale serve --bg --set-path / http://127.0.0.1:18789

# Existing app routes
tailscale serve --bg --set-path /api http://127.0.0.1:8787/api
tailscale serve --bg --set-path /mission-control http://127.0.0.1:3001/mission-control

# Police MC + Companion
tailscale serve --bg --set-path /police-mission-control http://127.0.0.1:3002/police-mission-control/
tailscale serve --bg --set-path /police-companion http://127.0.0.1:3004/police-companion

# Police API (and subpaths)
tailscale serve --bg --set-path /police-api http://127.0.0.1:3003
tailscale serve --bg --set-path /handsfree http://127.0.0.1:3003/handsfree
tailscale serve --bg --set-path /translator http://127.0.0.1:3003/translator
tailscale serve --bg --set-path /id-scanner http://127.0.0.1:3003/id-scanner
tailscale serve --bg --set-path /api/map-config http://127.0.0.1:3003/api/map-config

# verify
tailscale serve status
```

## 5) Health checks
```bash
curl -s https://<tailnet-host>/police-api/health
curl -s https://<tailnet-host>/police-api/stt/status
curl -s https://<tailnet-host>/handsfree/status
curl -s https://<tailnet-host>/translator/status
curl -s https://<tailnet-host>/police-companion/health
```

## 6) Common failure mode
- Symptom: UI shows `Unexpected token <` or JSON parsing errors.
- Cause: missing Tailscale Serve mapping, so request hits the wrong upstream and returns HTML.
- Fix: restore mappings above.
