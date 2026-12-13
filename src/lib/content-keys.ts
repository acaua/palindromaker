// The key vocabulary for document content, shared by the localStorage
// fallback, the IndexedDB backend and the codecs (which re-export them).
export const docKey = (id: string): string => `palindromaker:doc:${id}:v1`;
export const versionsKey = (id: string): string => `palindromaker:versions:${id}:v1`;

// The synchronous journal the persistence layer writes on every save. It
// keeps the last reading safe when an IndexedDB write cannot finish before
// the page goes away; recovery is the launcher's first job on the next load.
// One key per document: two tabs editing different documents must not
// overwrite each other's recovery.
export const JOURNAL_PREFIX = "palindromaker:journal:";
export const journalKey = (id: string): string => `${JOURNAL_PREFIX}${id}:v1`;

// Per-document revision keys live in localStorage: IndexedDB has no storage
// events, so a tiny synchronous revision is what tells another tab that a
// document changed.
export const docRevisionKey = (id: string): string => `palindromaker:docrev:${id}:v1`;

// Deleted documents keep their content in IndexedDB; this small pointer is the
// only record of them, so the trash survives a reload without the index. It is
// in the key vocabulary (not the trash module) because a library reset clears
// it alongside the other app keys.
export const TRASH_KEY = "palindromaker:trash:v1";

// Per-document conflict recovery copies. A reset clears them with the rest of
// the per-document keys.
export const CONFLICT_PREFIX = "palindromaker:conflict:";
export const conflictKey = (id: string): string => `${CONFLICT_PREFIX}${id}:v1`;
