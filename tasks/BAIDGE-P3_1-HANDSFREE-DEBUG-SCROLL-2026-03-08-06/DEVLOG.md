# DEVLOG — BAIDGE-P3_1-HANDSFREE-DEBUG-SCROLL-2026-03-08-06

## Changes
- Updated `src/components/dashboard/HandsfreeDemoPanel.tsx`:
  - Split panel into:
    - fixed header
    - scrollable body (`flex-1 min-h-0 overflow-y-auto`)
    - sticky action footer for START/STOP (`sticky bottom-0`)
  - Kept START/STOP controls outside the scrolling content so debug growth cannot push them away.
  - Increased and constrained Debug area with independent scrolling (`max-h-28 overflow-y-auto`).
  - Rendered full `debugLog` within constrained scroller (instead of only last 4 lines), preserving access via scroll.
- Updated `src/components/dashboard/HandsfreeDemoModal.tsx`:
  - Constrained modal height to viewport (`max-h-[92vh]`) and hid overflow at dialog shell.
  - Kept panel container bounded (`h-[560px] max-h-[92vh]`) to guarantee internal scroll behavior.

## UX checklist
- [x] START/STOP stays visible at bottom while panel content scrolls.
- [x] Long debug lines do not force controls off-screen.
- [x] Debug section itself scrolls independently.
- [x] Live Transcript remains visible in normal flow and reachable with panel scroll.
- [x] Modal respects viewport height and avoids content clipping overflow.

## QA checklist
- [x] Build passes (`npm run -s build`).
- [x] TypeScript/React compile okay for modified files.
- [x] No changes to API/state logic; layout-only update.
- [x] Existing button disable logic unchanged.
- [x] Existing speech/capture warning/error blocks unchanged.

## Commands run
- `git status --short --branch`
- `rg -n "Handsfree|START|STOP|Debug|Transcript|handsfree" -S src`
- `npm run -s build`
