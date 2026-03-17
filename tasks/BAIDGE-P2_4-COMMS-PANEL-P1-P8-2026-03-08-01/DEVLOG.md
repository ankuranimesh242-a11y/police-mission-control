# DEVLOG — BAIDGE-P2_4-COMMS-PANEL-P1-P8-2026-03-08-01

## Changes
- Updated `CommsPanel` channel grid to be denser/smaller (`grid-cols-3`, tighter padding, smaller text/icon sizing).
- Added explicit **All** channel tile at the top of communications channels.
- Implemented **All** behavior as broadcast target (Option A): selecting `All` sets active channel to `ALL` and PTT transmits to all available officers.
- Added clear PTT affordance for broadcast mode: button label shows `PUSH TO TALK · ALL` when `All` is selected.
- Updated comms data source in `Index.tsx` to pass `scenarioOfficers` (P1–P8) into both embedded and expanded Communications panel views (instead of only active officers).

## UX checklist
- [x] P1–P8 are visible in Communications panel.
- [x] Added `All` as first-class channel option.
- [x] `All` has active visual state and TX indicator.
- [x] Cards are denser/smaller and fit 9 tiles (All + P1..P8) without overflow.
- [x] Unavailable officers still visible but visually de-emphasized.

## QA checklist
- [x] Build compiles successfully.
- [x] No type errors introduced in touched files.
- [x] Channel toggle still deselects when clicking active tile.
- [x] Mute button still works per officer tile.
- [x] PTT disabled when no active channel.

## Commands run
- `git fetch origin && git switch -C feat/baidge-comms-p1-p8 origin/main`
- `npm run build`
