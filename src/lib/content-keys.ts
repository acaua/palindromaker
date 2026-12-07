// The key vocabulary for document content, shared by the localStorage
// fallback, the IndexedDB backend and the codecs (which re-export them).
export const docKey = (id: string): string => `palindromaker:doc:${id}:v1`;
export const versionsKey = (id: string): string => `palindromaker:versions:${id}:v1`;

// The synchronous journal the persistence layer writes on every save. It
// keeps the last reading safe when an IndexedDB write cannot finish before
// the page goes away; recovery is the launcher's first job on the next load.
export const JOURNAL_KEY = "palindromaker:journal:v1";

// Per-document revision keys live in localStorage: IndexedDB has no storage
// events, so a tiny synchronous revision is what tells another tab that a
// document changed.
export const docRevisionKey = (id: string): string => `palindromaker:docrev:${id}:v1`;
