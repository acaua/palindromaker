# 08 e2e and docs

Status: ready-for-human

- e2e: open saved → break → restore; type → Undo → Redo; trash survives reload; two-tab conflict key recovery; delete → back button shows restore.
- Unit coverage for the 10-minute window (not e2e).
- Update `AGENTS.md` and `CONTEXT.md`; keep `docs/adr/0010-save-means-snapshot.md` current.
- Follow-ups filed as `09`–`12` (`needs-triage`): per-row Keep, "that was a palindrome" strip, persist() + backup nudge, raw export for schema-invalid documents.

## Comments

Implemented with ADR-0010; see the unit and e2e tests named in the issue.
