# 07 Durable trash

Status: ready-for-human

- `src/lib/trash.ts`: pointer key, newest 10 / 30 days, pure add/remove/sweep and a store bound to storage + backend.
- `documents.remove` only unindexes; add `purge` for permanent deletion. Delete writes the pointer first, then unindexes; the inline undo uses the snapshot and drops the pointer.
- `/saved` "Recently deleted (n)" section with Restore; permanent delete lives on the deleted document's page.
- `/d/:id` and `/p?doc=` show a restore card for a trashed id.
- `documents.clear()` clears the trash key; a live write or successful restore drops the pointer; the sweep drops expired, missing-content and live-id entries.

## Comments

Implemented with ADR-0010; see the unit and e2e tests named in the issue.
