# Python integration + Handsfree fallback

## Purpose
This branch wires incoming Python telemetry into live dashboard state and makes Handsfree status updates resilient when SSE drops.

## Behavior changed
- `useDashboardState.applyPythonData(data)` now applies Python payloads directly to UI state:
  - officers: heart rate, position, status, connectivity fields
  - transcripts: appended as `py-t*` lines (keeps latest 80)
  - alerts: prepended as `py-a*` alerts (keeps latest 20)
  - system health: merges incoming gps/audio/aiTranscription
- `Index.tsx` now calls `applyPythonData` from `python.onData(...)` instead of only logging payloads.
- `useHandsfreeDemo` now falls back to `loadStatus()` polling (3.5s) **only** when SSE/status stream errors. Polling is cleared automatically once status events resume.
- `usePythonIntegration` now uses safe unknown-error handling for connect/poll/command failures.

## What Python sends
Expected payload matches `PythonIncomingData` and may include:
- `officers[]` (id, optional position/heartRate/status/connection fields)
- `transcripts[]` (officerId, text, optional confidence/keywords/urgent)
- `alerts[]` (type, description, confidence, optional officerId)
- `systemHealth` (gps/audio/aiTranscription)

## How to test
1. Start frontend and Python bridge/server as in project setup.
2. Send sample Python payload with officer, transcript, and alert entries.
3. Verify dashboard updates live (officer card/map/transcript/alerts).
4. Stop or break Handsfree SSE stream.
5. Verify status still refreshes via fallback polling; restore SSE and confirm polling stops.

## Config / env vars
No new env vars were introduced in this PR. Existing Python/Handsfree endpoints/config are reused.

## Failure modes and debugging
- Corrupt localStorage Python config: hook falls back to defaults.
- Python request failure: `lastError` is populated, status may move to `error` on connect failure.
- SSE stream failure: server marked offline, fallback polling starts, reconnect timer retries.
- Debug tips:
  - browser console/network: inspect Python fetch and Handsfree stream failures
  - verify payload shape contains valid `officerId`/`id` mappings
  - check hook state (`lastError`, `status`, command log) in React dev tools
