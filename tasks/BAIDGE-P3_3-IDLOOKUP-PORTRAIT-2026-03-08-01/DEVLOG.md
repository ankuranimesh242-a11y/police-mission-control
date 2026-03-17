# DEVLOG — BAIDGE-P3_3-IDLOOKUP-PORTRAIT-2026-03-08-01

## Changes
- Added EXIF orientation parser utility for JPEG uploads:
  - `src/utils/exif_orientation.ts`
- Updated ID Lookup modal:
  - Immediate local preview kept.
  - Added manual rotate controls (Left/Right 90°).
  - Rotation model now combines EXIF + manual (+ scanner rotation during crop).
  - Added clearer OCR progress/status staging.
  - Added explicit portrait extraction failure message.
  - Added retry label on scan button after errors.
  - Removed fake portrait fallback behavior after scan; only real extracted portrait is shown.
- Updated portrait crop heuristics:
  - Deterministic landscape crop region now biased to left-side portrait area.
  - Default fallback crop shifted to left side.
  - `createPortraitPhotoUrl` now returns `null` on extraction/canvas failure instead of returning full card source.
- Tests:
  - Updated `idLookupModal` tests for EXIF mock + extraction failure UX.
  - Updated `idPortraitCrop` heuristic expectation for left-side crop behavior.

## UX checklist
- [x] Local image preview appears immediately on file select.
- [x] Manual rotate controls are visible before scan.
- [x] OCR status shows staged progress and rotation context.
- [x] Portrait slot shows extracted portrait when available.
- [x] Explicit failure message shown when portrait extraction fails.
- [x] Retry path is visible (`Retry ID scan`).
- [x] No fake portrait fallback after failed extraction.

## QA checklist
- [x] `npx vitest run src/test/idLookupModal.test.tsx src/test/idPortraitCrop.test.ts src/test/idScanner.test.ts`
- [x] `npm run build`
- [ ] Full suite has pre-existing unrelated failure (`tacticalMapIcons.test.tsx`).
- [ ] Manual visual QA with provided reference files (not run in this subagent session).

## Commands run
- `git fetch origin && git switch -c feat/baidge-p3_3-idlookup-portrait origin/main`
- `npm test` (revealed unrelated existing failing test)
- `npx vitest run src/test/idLookupModal.test.tsx src/test/idPortraitCrop.test.ts src/test/idScanner.test.ts`
- `npm run build`
