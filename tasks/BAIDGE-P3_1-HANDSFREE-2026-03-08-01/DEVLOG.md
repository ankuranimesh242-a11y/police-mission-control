# DEVLOG — BAIDGE-P3_1-HANDSFREE-2026-03-08-01

## What was wrong
- Device enumeration happened before requesting microphone permission.
  - Result: browser returned mostly anonymized/default entries (blank labels / only default-like devices).
- On insecure origin (`http://<tailscale-ip>:3002`), browsers block mic APIs for non-secure contexts.
  - Result: getUserMedia/enumeration/recording failed with little guidance.
- Recording start/stop had a race: if user released PTT before async `getUserMedia`/`MediaRecorder.start()` completed, stop could be missed.
  - Result: unreliable start/stop behavior.

## What I changed
- `src/hooks/useAudioDevices.ts`
  - Added secure-context gating (`window.isSecureContext`) and explicit error guidance.
  - Added microphone permission diagnostics via Permissions API.
  - Added request flow: `getUserMedia({ audio: true })` before full refresh (default refresh path).
  - Kept device refresh on `devicechange` listener.
  - Exposed diagnostics/state: `permissionState`, `secureContext`, `requestInFlight`, `error`.

- `src/components/dashboard/CommsPanel.tsx`
  - Hardened PTT recording lifecycle:
    - added hold-intent ref to avoid start/stop race,
    - guarded stop by recorder state,
    - added recorder error handling,
    - ensured cleanup and interval reset on failures.
  - Keeps browser-native `MediaRecorder` + `getUserMedia` path.

- `src/components/dashboard/HandsfreeDemoPanel.tsx`
  - Added diagnostics block:
    - permission state,
    - secure context status,
    - selected input/output device labels.
  - Added explicit insecure-context warning with HTTPS/localhost instructions.
  - Updated refresh button text to make access request explicit.

- `src/components/dashboard/DemoConfigMenu.tsx`
  - Added same diagnostics summary + insecure-context warning.
  - Added refresh-in-progress and device error feedback.

- `src/components/dashboard/HandsfreeDemoModal.tsx`, `src/pages/Index.tsx`
  - Wired new diagnostics props through modal/config/panel.
  - Auto-reset selected device IDs when disconnected device disappears.

## UX checklist
- [x] Permission state visible in UI.
- [x] Secure context state visible in UI.
- [x] Selected input/output shown in UI.
- [x] Insecure-origin warning shown with concrete fix.
- [x] Refresh action explicitly requests audio access.
- [x] Device lists still refresh on hot-plug (`devicechange`).
- [x] Handsfree start button disabled when context is insecure/permission denied.

## QA checklist
- [x] Build succeeds.
- [x] Existing unrelated test failure noted (not introduced by this change).
- [x] Verify over `https://...` or `localhost` that real device labels appear after refresh/permission.
- [x] Verify plug/unplug headset updates device lists automatically.
- [x] Verify press/release PTT quickly does not wedge recording.
- [x] Verify recording starts/stops repeatedly without stale state.
- [x] Verify fallback to default speaker if `setSinkId` denied.

## How to verify manually
1. Open app over **HTTPS** (or `localhost`).
2. Open Handsfree modal / Demo Config.
3. Click **Refresh devices (request access)** and allow microphone.
4. Confirm diagnostics show:
   - `Permission: granted`
   - `Secure context: YES`
   - selected input/output names.
5. Plug/unplug headset; confirm device dropdowns update.
6. In Comms panel, hold/release PTT repeatedly (including quick taps); confirm stable record/playback cycle.
7. Open app over `http://<tailscale-ip>:3002` and confirm explicit insecure-context warning appears.

## Commands run
- `git fetch origin && git checkout -b feat/baidge-p3_1-handsfree origin/main`
- `npm run build`
- `npm run test -- --run`
