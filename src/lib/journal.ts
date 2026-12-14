import { journalKey, JOURNAL_PREFIX } from "@/lib/content-keys";
import { asRecord, asString } from "@/lib/json";
import { readRaw } from "@/lib/storage";
import type { StorageLike } from "@/lib/storage";
import { isStoredDocument } from "@/lib/stored-document";
import type { StoredDocument } from "@/lib/stored-document";

// The record codec for the synchronous safety net around an asynchronous
// IndexedDB write: one journal per document, parsed, read, written and cleared
// here. The sequence that uses it (journal -> compare-and-write -> Revision
// announcement -> clear) lives in stored-write.ts, so the writer and its
// recovery cannot drift apart.
//
// The revision fields make a crashed tab's journal harmless when another tab
// has written the document since. The key is per document too: two tabs
// editing different documents cannot overwrite each other's recovery.

export interface Journal {
  id: string;
  at: string;
  base: string | null;
  next: string;
  stored: StoredDocument;
}

export const parseJournal = (raw: string | null): Journal | null => {
  if (raw === null) return null;
  try {
    const parsed = asRecord(JSON.parse(raw));
    if (!parsed) return null;
    const id = asString(parsed.id);
    const at = asString(parsed.at);
    const next = asString(parsed.next);
    const base = parsed.base === null || parsed.base === undefined ? null : asString(parsed.base);
    if (!id || !at || !next || base === undefined || !isStoredDocument(parsed.stored)) return null;
    return { id, at, base, next, stored: parsed.stored };
  } catch {
    return null;
  }
};

export const readJournal = (storage: StorageLike | null, id: string): Journal | null =>
  parseJournal(readRaw(storage, journalKey(id)));

export const writeJournal = (storage: StorageLike | null, id: string, journal: Journal): void => {
  if (!storage) return;
  try {
    storage.setItem(journalKey(id), JSON.stringify(journal));
  } catch {
    // the journal is best effort; the IndexedDB write is the primary path
  }
};

export const clearJournal = (storage: StorageLike | null, id: string): void => {
  if (!storage) return;
  try {
    storage.removeItem(journalKey(id));
  } catch {
    // nothing else can be done
  }
};

// A completed write may only clear the journal it wrote. The timestamp alone
// is not enough: two saves can land in the same millisecond, and the newer one
// would be cleared by the older one's completion.
export const clearJournalIfMatches = (
  storage: StorageLike | null,
  id: string,
  at: string,
  next: string,
): void => {
  const journal = readJournal(storage, id);
  if (journal?.at === at && journal.next === next) clearJournal(storage, id);
};

// The document id a journal key names, without parsing the record: a corrupt
// journal still needs a name in the recovery report.
export const journalIdOf = (key: string): string =>
  key.startsWith(JOURNAL_PREFIX) ? key.slice(JOURNAL_PREFIX.length).replace(/:v\d+$/, "") : key;
