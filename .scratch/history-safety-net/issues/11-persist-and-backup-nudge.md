# 11 Persist storage and nudge backups

Status: needs-triage

Ask the browser to persist the origin, and nudge a backup from the library when the only durable copy is getting stale.

- After the first successful document save, call `navigator.storage.persist()` when it exists; a denial is a quiet no-op, not an error banner.
- The library's backup card gains a nudge when `lastBackupAt` is old or the library has grown substantially since it, phrased as a suggestion, not a warning.
- Keep this separate from the trash TTL: persistence protects against eviction, not against a mistaken delete.
- Test the nudge decision as a pure function; the persist call is browser-only.
- Update ADR-0010 and the library hint when this lands.
