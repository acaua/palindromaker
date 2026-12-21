import type { JSONContent } from "@tiptap/core";

import type { ContentBackend } from "@/lib/content-backend";
import { docRevisionKey, JOURNAL_PREFIX } from "@/lib/content-keys";
import {
  clearJournal,
  clearJournalIfMatches,
  journalIdOf,
  parseJournal,
  writeJournal,
} from "@/lib/journal";
import { localId } from "@/lib/local-id";
import { STORED_DOCUMENT_VERSION, revisionOfRaw } from "@/lib/stored-document";
import type { StoredDocument } from "@/lib/stored-document";
import { readRaw, storageKeys } from "@/lib/storage";
import type { StorageLike } from "@/lib/storage";

// The one sequence that makes a reading durable: journal, compare-and-write
// the record, announce the new Revision to other tabs, clear the journal. The
// editor's save, the crash recovery and the pending-document adoption all
// cross this seam, so a new step or a journal field changes once instead of
// in three copies that have to remember to agree.
//
// The index meta is deliberately outside the seam: it belongs to the catalog,
// so a recovered reading is handed back through `onRecovered` and the caller
// records it. That keeps this module free of the document store.

export interface StoredWriteContext {
  storage: StorageLike | null;
  backend: ContentBackend;
  // injected so a test can pin the journal's identity and timestamp
  now?: () => string;
}

export type WriteOutcome =
  | { status: "written"; stored: StoredDocument }
  // the record moved since its base was read; currentRevision is what to
  // rebase on, and it is null when the record no longer exists
  | { status: "conflict"; currentRevision: string | null }
  | { status: "failed" }
  | { status: "unavailable" };

export type RecoveryStatus = "recovered" | "stale" | "corrupt" | "failed" | "live";

export interface RecoveryEntry {
  id: string;
  status: RecoveryStatus;
}

export interface RecoverOptions {
  // called for a reading that was written back, before its journal is
  // cleared; the caller records it in the index
  onRecovered?: (id: string, stored: StoredDocument) => void;
  // a journal whose document is being edited in another live tab is not ours
  // to finish: leave it in place for that tab (or a later load after it is
  // gone) instead of replaying or dropping it
  isLiveElsewhere?: (id: string) => boolean | Promise<boolean>;
}

const isoNow = (): string => new Date().toISOString();

// The revision key is the cross-tab notification: IndexedDB has no storage
// events. A storage that refuses it leaves the other tabs unaware, so the
// write is reported as failed and the journal survives for the next load.
const announceRevision = (storage: StorageLike, id: string, revision: string): boolean => {
  try {
    storage.setItem(docRevisionKey(id), revision);
    return true;
  } catch {
    return false;
  }
};

const forgetKey = (storage: StorageLike, key: string): void => {
  try {
    storage.removeItem(key);
  } catch {
    // best effort: a key that cannot be removed stays corrupt for the next load
  }
};

export const writeStoredDocument = async (
  { storage, backend, now = isoNow }: StoredWriteContext,
  { id, text, doc, base }: { id: string; text: string; doc: JSONContent; base: string | null },
): Promise<WriteOutcome> => {
  if (!storage) return { status: "unavailable" };
  const at = now();
  const stored: StoredDocument = {
    version: STORED_DOCUMENT_VERSION,
    revision: localId(),
    text,
    doc,
  };
  // synchronous, before any await: this is what survives the tab closing
  writeJournal(storage, id, { id, at, base, next: stored.revision, stored });
  const result = await backend.writeDoc(id, JSON.stringify(stored), base);
  if (result === "conflict") {
    return { status: "conflict", currentRevision: revisionOfRaw(await backend.readDoc(id)) };
  }
  if (result === "failed") return { status: "failed" };
  if (!announceRevision(storage, id, stored.revision)) return { status: "failed" };
  clearJournalIfMatches(storage, id, at, stored.revision);
  return { status: "written", stored };
};

// A journal is recoverable while the record still carries the revision its
// save started from, or the one it was about to write. Anything else means
// another tab advanced the document, so replaying would overwrite newer text.
const canRecover = async (
  backend: ContentBackend,
  journal: { id: string; base: string | null; next: string },
): Promise<{ ok: boolean; current: string | null }> => {
  const current = revisionOfRaw(await backend.readDoc(journal.id));
  if (current === null) return { ok: journal.base === null, current };
  return { ok: current === journal.base || current === journal.next, current };
};

// Finish every journal an interrupted save left behind, or drop the ones a
// newer write has made stale. The compare-and-write uses the record's current
// revision as its base, so two tabs cannot both replay the same journal.
export const recoverStoredDocuments = async (
  { storage, backend }: StoredWriteContext,
  { onRecovered, isLiveElsewhere }: RecoverOptions = {},
): Promise<RecoveryEntry[]> => {
  const entries: RecoveryEntry[] = [];
  if (!storage) return entries;
  for (const key of storageKeys(storage)) {
    if (!key.startsWith(JOURNAL_PREFIX)) continue;
    const journal = parseJournal(readRaw(storage, key));
    if (!journal) {
      forgetKey(storage, key);
      entries.push({ id: journalIdOf(key), status: "corrupt" });
      continue;
    }
    if (await isLiveElsewhere?.(journal.id)) {
      entries.push({ id: journal.id, status: "live" });
      continue;
    }
    const { ok, current } = await canRecover(backend, journal);
    if (!ok) {
      clearJournal(storage, journal.id);
      entries.push({ id: journal.id, status: "stale" });
      continue;
    }
    const result = await backend.writeDoc(journal.id, JSON.stringify(journal.stored), current);
    if (result !== "ok") {
      // a revision that moved between the check and the write is stale; a
      // refused write keeps its journal for the next sweep
      if (result === "conflict") clearJournal(storage, journal.id);
      entries.push({ id: journal.id, status: result === "conflict" ? "stale" : "failed" });
      continue;
    }
    // the new revision is what tells any other open tab the recovered content
    if (!announceRevision(storage, journal.id, journal.next)) {
      entries.push({ id: journal.id, status: "failed" });
      continue;
    }
    onRecovered?.(journal.id, journal.stored);
    clearJournalIfMatches(storage, journal.id, journal.at, journal.next);
    entries.push({ id: journal.id, status: "recovered" });
  }
  return entries;
};
