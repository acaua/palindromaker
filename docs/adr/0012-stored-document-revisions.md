---
status: accepted
---

# Stored document revisions are part of the record (schema v2)

The localStorage revision key was a notification, not a lock. A save checked
it before the asynchronous IndexedDB write and wrote a new one after, so two
tabs could both pass the check and one stored text could be lost. The journal
also used the localStorage key as its authority, which let a deleted
document's journal bring it back.

The stored document is now a v2 record:

```ts
{ version: 2, revision: string, text: string, doc: JSONContent }
```

## Decisions

- **The revision lives in the document record.** `ContentBackend.writeDoc`
  takes the expected revision and compares-and-writes it inside one IndexedDB
  readwrite transaction (`ok | conflict | failed`). The localStorage backend
  does the same synchronously as the blocked-IndexedDB fallback. The
  localStorage revision key remains only the cross-tab notification.
- **Saves are serialized per tab.** A save already in flight queues the latest
  text instead of issuing a second compare-and-write against the same base.
  A conflict refreshes the recovery copy and stops saving until the user
  chooses; “keep mine” rebases on the current record revision and retries.
- **The journal is authoritative against the record.** Recovery reads the
  record revision; a journal is recoverable only when the record is still at
  its base or already at its next revision. Recovery writes through the same
  compare-and-write. A tombstone revision is written when a document is
  unindexed and the journal is cleared, so a deleted document cannot be
  resurrected.
- **Pruning purges content.** After the index commit, the pruned ids are
  deleted from the content backend, not only the legacy localStorage keys.
- **A corrupt timeline is not a complete backup.** `listModels` carries
  `versionsCorrupt`; the library counts it as unreadable and does not set
  `lastBackupAt` for that backup.
- **No legacy migration.** The one-document `palindromaker:doc:v1`/archive
  migration and the `documents-v1` rollback path are removed. A v1 record is
  not read as a v2 record; this release assumes the one-time reset documented
  in the README.
- **Persistence is requested once content exists.** After the first successful
  save, the app asks `navigator.storage.persist()` as a best-effort protection
  against eviction; the backup remains the only durable copy.
- **A pending document is not silently purged.** Creating a new document only
  removes an unindexed previous pending document with no readable text; an
  in-flight save or a journal is indexed first.

## Consequences

- The content store is keyed by document id; there is no separate revision
  schema in IndexedDB, but every new record carries `revision`.
- Existing localStorage v1 document records are ignored. Clear site data after
  taking a backup; the old `documents-v1` tag cannot read v2 records.
- The test suite covers simultaneous two-tab saves, fake-IndexedDB pruning,
  corrupt-timeline backups, in-flight pending documents, journal/trash
  resurrection and IndexedDB open retries.
