# 03 Baseline on open

Status: ready-for-human

- `DocumentSession` gains `indexed` (from `documents.meta(id)`); blocked-storage fallback uses `indexed: false`.
- `useVersionCapture` records the opened text as `manual` once when indexed and the newest version differs.
- A pending document (sample/blank New) is never captured; the baseline never fires the version hint.

## Comments

Implemented with ADR-0010; see the unit and e2e tests named in the issue.
