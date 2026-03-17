# DEVLOG — BAIDGE-P3_1-HANDSFREE-WEBSPEECH-MESSAGING-2026-03-08-05

## Changes
- Updated unsupported Web Speech API message in `src/components/dashboard/HandsfreeDemoPanel.tsx`.
  - Explicitly states Firefox/Zen is unsupported.
  - Explicitly recommends Chrome/Chromium for wake phrase + live transcript.
  - Explicitly states manual START/STOP still works.
- Added `wakePhraseDisabled` UI state for speech-unsupported browsers.
- Disabled wake-phrase-only UI surfaces (with tooltip when unsupported):
  - Trigger phrase/end phrase line is visually disabled (`opacity-50`, `cursor-not-allowed`, `aria-disabled`) and shows tooltip.
  - Live transcript box is visually disabled (`opacity-50`, `aria-disabled`) and shows tooltip.
  - Unsupported transcript placeholder now says `— disabled: use Chrome/Chromium —`.
- Left manual START/STOP controls untouched so they remain available when Web Speech API is unsupported.

## UX checklist
- [x] Unsupported banner names Firefox/Zen explicitly.
- [x] Unsupported banner recommends Chrome/Chromium explicitly.
- [x] Manual fallback is explicit in copy.
- [x] Wake-phrase-specific UI is visibly disabled when unsupported.
- [x] Disabled wake-phrase UI includes tooltip guidance.
- [x] START/STOP controls remain visible and operable (subject to existing mic/server prerequisites).

## QA checklist
- [x] `npm run build` passes.
- [x] TypeScript/React compile passes via Vite build.
- [x] Unsupported-state copy matches requirement language intent.
- [x] No behavior faking added.

## Commands run
- `git status --short --branch`
- `rg -n "SpeechRecognition|speech recognition|unsupported|wake|handsfree|transcript|START|STOP|manual" src -S`
- `npm run build`
