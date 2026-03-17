# Handbook coverage rule

This project follows a **manual-first** rule:

- If a pull request changes anything under `src/`, it must also include a handbook update under `docs/handbook/`.
- The CI check (`scripts/check-handbook.mjs`) enforces this on every PR.

## Why

Code explains *what* changed. Handbook docs explain *how the feature should be operated and trusted*.

Keeping both in the same PR prevents behavior drift and makes debugging and handoff faster.

## How to add or update a handbook doc

1. Add or edit a Markdown file in `docs/handbook/`.
2. Prefer one file per feature area.
3. Include, at minimum:
   - Feature intent and scope
   - Runtime behavior and state model
   - Operator actions (manual fallback and recovery)
   - Acceptance criteria that can be verified in PR review
4. Reference any relevant ticket/spec IDs in the doc.

## Naming guidance

- Use short, stable names tied to behavior (`swedish-id-scanner.md`, `runtime-trust.md`).
- Avoid ticket-only names so docs remain discoverable after milestones close.

## Updating STATE.yaml

Agents must update `STATE.yaml` at **each stage gate**:

- Branch start: add entry in `backlog[]` or `active[]` and set stage to `dev`.
- READY:UX handoff: set stage to `ux-review` and reassign to UX reviewer.
- READY:QA handoff: set stage to `qa` and reassign to QA.
- Merge-ready: set stage to `merge-ready` and include the candidate commit.
- Merged: move entry from `active[]`/`backlog[]` to `merged[]` with merge date.

Commit `STATE.yaml` updates in the same PR as the stage transition they represent.
