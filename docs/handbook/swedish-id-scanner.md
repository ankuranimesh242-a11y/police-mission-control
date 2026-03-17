# Swedish ID Scanner (IDLookupModal OCR)

## Feature

`IDLookupModal` includes an OCR pipeline for Swedish ID/license card lookup.

## How it works

1. User uploads a card image in `IDLookupModal`.
2. Image preprocessing runs in-browser on a canvas:
   - Convert to grayscale
   - Compute Otsu threshold
   - Apply binary thresholded output
3. Preprocessed image is sent to `Tesseract.recognize` for OCR.
4. Parsed values populate editable profile fields.

## Swedish field parsing

The parser first tries numbered Swedish ID fields:

- Last name regex: `1\.\s*([A-ZÅÄÖ-]+)`
- First name regex: `2\.\s*([A-ZÅÄÖ\s-]+)`

When both match, full name is assembled as:

`<first names> <last name>`

## Fallback behavior

If numbered fields are not found:

- Try generic labeled-name parsing (`name` / `namn`)
- Then use manual field mapping in the UI so operators can correct or complete extracted values

## Acceptance criteria

- OCR correctly extracts the cardholder name from a pink Swedish ID card under typical indoor lighting.
- If OCR is partial/noisy, operator can complete mapping manually in the same modal without leaving flow.

## 2026-03-03 update: topnav + OCR integration hardening

This branch extends the Swedish ID scanner flow with production-oriented behavior:

- Topnav integration for launching scanner from the main UI flow.
- OCR proxy defaults and port wiring aligned to `3002` (UI) + `3003` (OCR API).
- Parser robustness improvements for Swedish IDs (4a/4b/4c/4d extraction edge cases).
- Safer payload schema mapping and cleaner field labels in lookup output.
- Added/updated regression checks for scanner-related frontend/backend behavior.

Operational note:
- Keep scanner upload path routed through `/id-scanner/scan` in frontend and proxy to OCR API via Vite/server config.

## 2026-03-03 update: release merge wave extras (dual upload + reorientation)

Release branch adds scanner UX and capture robustness beyond the topnav integration:

- Dual-image upload flow (front/back) with clearer state handling.
- Automatic image reorientation before OCR to reduce bad reads from rotated photos.
- Demo registry modal and data-flow wiring used for showcase runs.
- Additional scanner-related frontend adjustments under `src/components/dashboard/`.

When validating this release branch, prioritize:
1) front/back upload transitions,
2) orientation-correct OCR outcomes,
3) modal open/close + persistence behavior.
