# History safety net

Status: resolved

## Problem

The version timeline could lose the reading a writer cares about:

- opening a document never recorded its text, so an accidental destruction could leave no copy;
- automatic captures within ten minutes rewrote the newest auto version, including palindromes;
- the star was metadata only, so "saved" did not mean a snapshot existed;
- a restore overwrote the current text even when the pre-restore snapshot failed;
- blocked storage, cross-tab conflicts and delete had silent loss paths.

## Invariants

1. No silent loss: when persistence is off or a write failed, the editor says so and offers **Copy my text**.
2. A saved reading has a pinned, prune-resistant copy; accidental edits are undoable for the session and restorable after.
3. Destructive actions are recoverable: history restore, conflict recovery, durable delete trash.

## Decisions

- Version gains `pinned` and `palindromic`. The ordinary 30-version / 200k caps count unpinned versions only; pins add up to 50 / 1M, oldest pin released first. Never coalesce a pinned or palindromic entry; prune unpinned non-palindromes first.
- Pins bypass the three-letter floor (a two-letter palindrome is a real reading); `MAX_VERSION_TEXT` still applies.
- Save = star + pin (the star lands first). Pin failures still star and warn. Version results are typed (`appended | duplicate | too_long | too_short | failed`).
- Baseline on open for indexed documents only, recorded as `manual`, never firing the version hint.
- History drawer: "Kept" badge, Clear unpinned (two-step), corrupt timeline keeps "Reset history (all)", restore blocked only on a failed snapshot.
- Undo/redo buttons in the status bar, session-scoped.
- At-risk strip for blocked storage / failed save with Copy my text; conflict recovery strip backed by `palindromaker:conflict:<id>:v1`.
- Durable trash: `palindromaker:trash:v1` pointer, content kept in IndexedDB, newest 10 / 30 days; an `evicted` list keeps the pointers the cap pushed out so the sweep purges them; purge removes the pointer only after the content write; `/d/:id` and `/p?doc=` show restore instead of the editor; clear/reset removes it; live writes drop it.

## Issues

- `01` version model (pinned, palindromic, typed results, prune, merge)
- `02` save + drawer + restore guard
- `03` baseline on open
- `04` visible undo/redo
- `05` at-risk strip
- `06` conflict recovery
- `07` durable trash
- `08` e2e and docs

### Follow-ups

- `09` per-row Keep (resolved)
- `10` "that was a palindrome" restore strip (resolved)
- `11` persist storage + backup nudge (resolved)
- `12` raw export for schema-invalid documents (resolved)

## Outcome

Implemented and shipped with the data-safety work and follow-ups `09`–`12`
(`src/lib/versions.ts`, `document-session.ts`, `conflict-recovery.ts`,
`trash.ts`, `work-at-risk.tsx`, `history-drawer.tsx`,
`palindrome-restore-strip.tsx`, `saved-page.tsx`). Pinned by
`e2e/history-safety.spec.ts`, `e2e/saved.spec.ts` and the colocated unit
tests (`versions.test.ts`, `document-session.test.ts`, `trash.test.ts`,
`stored-write.test.ts`, `conflict-recovery.test.ts`, `editor.test.tsx`).
Closed 2026-12-21; the spec stays as the record of the invariants.
