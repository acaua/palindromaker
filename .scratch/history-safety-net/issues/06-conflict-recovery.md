# 06 Conflict recovery

Status: ready-for-human

- `src/lib/conflict-recovery.ts`: `palindromaker:conflict:<id>:v1` codec (`{ version, at, text, doc }`), never-throw write, 7-day staleness, schema validation.
- `createPersistence`: write on `raiseConflict` and refresh on hide/unload while conflicted; clear on resolution.
- Editor strip: Recover / Dismiss; recovery uses `setContent` so it is undoable and appends the prior text first.

Tests: latest text survives hide, stale/invalid keys are dropped, key clears on both resolutions.

## Comments

Implemented with ADR-0010; see the unit and e2e tests named in the issue.
