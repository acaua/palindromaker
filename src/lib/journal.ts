import type { ContentBackend } from "@/lib/content-backend";
import { docRevisionKey, journalKey, JOURNAL_PREFIX } from "@/lib/content-keys";
import type { DocumentsStore, StoredDocument } from "@/lib/documents";
import { asRecord, asString } from "@/lib/json";
import { readsBothWays } from "@/lib/letters";
import { readRaw, storageKeys } from "@/lib/storage";
import type { StorageLike } from "@/lib/storage";

// The synchronous safety net around an asynchronous IndexedDB write. Every
// save writes this journal before the write starts; a completed write removes
// it. If the page goes away in between, the next load writes the journal's
// document back and the edit is not lost. The revision fields make a crashed
// tab's journal harmless when another tab has written the document since.
// The key is per document: two tabs editing different documents cannot
// overwrite each other's recovery.

export interface Journal {
  id: string;
  at: string;
  base: string | null;
  next: string;
  stored: StoredDocument;
}

const isStored = (value: unknown): value is StoredDocument => {
  const stored = asRecord(value);
  if (!stored || stored.version !== 1 || typeof stored.text !== "string") return false;
  const doc = asRecord(stored.doc);
  return !!doc && doc.type === "doc" && Array.isArray(doc.content);
};

const parseJournal = (raw: string | null): Journal | null => {
  if (raw === null) return null;
  try {
    const parsed = asRecord(JSON.parse(raw));
    if (!parsed) return null;
    const id = asString(parsed.id);
    const at = asString(parsed.at);
    const next = asString(parsed.next);
    const base = parsed.base === null || parsed.base === undefined ? null : asString(parsed.base);
    if (!id || !at || !next || base === undefined || !isStored(parsed.stored)) return null;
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

export const clearJournalIfMatches = (
  storage: StorageLike | null,
  id: string,
  at: string,
): void => {
  const journal = readJournal(storage, id);
  if (journal?.at === at) clearJournal(storage, id);
};

// A journal is recoverable when another tab has not advanced the revision
// past it. `base` is the revision the failed save started from and `next` is
// the stamp it would have written; both are safe to replace.
const canRecover = (storage: StorageLike | null, journal: Journal): boolean => {
  const current = readRaw(storage, docRevisionKey(journal.id));
  if (current === null) return journal.base === null;
  return current === journal.base || current === journal.next;
};

// Recover every journal left by an interrupted save. Writing the document is
// only half of the sequence: the metadata index is updated too, so a first
// edit whose save never finished still appears in the library (and is not
// treated as an unindexed pending document by the next New).
export const recoverJournals = async (
  storage: StorageLike | null,
  backend: ContentBackend,
  documents: DocumentsStore,
): Promise<Journal[]> => {
  const recovered: Journal[] = [];
  for (const key of storageKeys(storage)) {
    if (!key.startsWith(JOURNAL_PREFIX)) continue;
    const journal = parseJournal(readRaw(storage, key));
    if (!journal) {
      try {
        storage?.removeItem(key);
      } catch {
        // best effort
      }
      continue;
    }
    if (!canRecover(storage, journal)) {
      // another tab owns a newer revision; the journal is stale
      clearJournal(storage, journal.id);
      continue;
    }
    if (!(await backend.writeDoc(journal.id, JSON.stringify(journal.stored)))) continue;
    // finish the sequence the interrupted save would have completed: the new
    // revision lets any other open tab notice the recovered content
    try {
      if (storage) storage.setItem(docRevisionKey(journal.id), journal.next);
    } catch {
      // the journal still carries the text; the content backend already has it
    }
    documents.updateFromEditor(journal.id, {
      text: journal.stored.text,
      isPalindrome: readsBothWays(journal.stored.text),
    });
    clearJournalIfMatches(storage, journal.id, journal.at);
    recovered.push(journal);
  }
  return recovered;
};
