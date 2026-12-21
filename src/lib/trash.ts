import { TRASH_KEY } from "@/lib/content-keys";
import { parseMeta } from "@/lib/documents";
import type { DocumentMeta, DocumentsStore } from "@/lib/documents";
import { asRecord, asString } from "@/lib/json";
import { readJson } from "@/lib/storage";
import type { StorageLike } from "@/lib/storage";

// Deleting a document takes it out of the library and leaves its content and
// timeline in IndexedDB. This pointer is the only record of it, so the trash
// survives a reload without changing the index: a deleted document is
// invisible for the same reason a pending one is — it is not listed. A live
// write or a restore drops the pointer; the sweep purges expired, missing or
// resurrected entries.
//
// When the tenth pointer is pushed out, its id moves to `evicted` instead of
// being forgotten: the sweep purges that content and retries when the backend
// cannot, so a capped trash cannot orphan documents silently.
export const MAX_TRASH = 10;
export const TRASH_TTL_DAYS = 30;
export const TRASH_TTL_MS = TRASH_TTL_DAYS * 24 * 60 * 60 * 1000;
// Deleting writes the pointer before unindexing, so a sweep in another tab can
// see the pointer while the document is still live. Fresh pointers are left
// alone until the delete settles; a live id is never purged.
export const TRASH_SETTLE_MS = 60_000;

export interface TrashEntry {
  id: string;
  deletedAt: string;
  meta: DocumentMeta;
}

export interface TrashState {
  version: 1;
  entries: TrashEntry[];
  // documents whose pointer no longer fits: their content is waiting to be
  // purged by the sweep
  evicted: string[];
}

export const emptyTrash = (): TrashState => ({ version: 1, entries: [], evicted: [] });

export const parseTrash = (value: unknown): TrashState | null => {
  const state = asRecord(value);
  if (!state || state.version !== 1 || !Array.isArray(state.entries)) return null;
  const entries: TrashEntry[] = [];
  const seen = new Set<string>();
  for (const raw of state.entries) {
    const entry = asRecord(raw);
    if (!entry) continue;
    const id = asString(entry.id);
    const deletedAt = asString(entry.deletedAt);
    const meta = parseMeta(entry.meta);
    if (!id || !meta || meta.id !== id) continue;
    if (!deletedAt || Number.isNaN(Date.parse(deletedAt))) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    entries.push({ id, deletedAt, meta });
  }
  entries.sort((left, right) => Date.parse(left.deletedAt) - Date.parse(right.deletedAt));
  const kept = entries.slice(-MAX_TRASH);
  const keptIds = new Set(kept.map((entry) => entry.id));
  const evicted: string[] = [];
  const evictedSeen = new Set<string>();
  if (Array.isArray(state.evicted)) {
    for (const raw of state.evicted) {
      const id = asString(raw);
      if (!id || keptIds.has(id) || evictedSeen.has(id)) continue;
      evictedSeen.add(id);
      evicted.push(id);
    }
  }
  // entries pushed out by an older store (or a hand-edited state) also need
  // purging, not silent disappearance
  for (const entry of entries.slice(0, -MAX_TRASH)) {
    if (!evictedSeen.has(entry.id)) {
      evictedSeen.add(entry.id);
      evicted.push(entry.id);
    }
  }
  return { version: 1, entries: kept, evicted };
};

export const readTrash = (storage: StorageLike | null): TrashState =>
  parseTrash(readJson(storage, TRASH_KEY)) ?? emptyTrash();

const writeTrash = (storage: StorageLike | null, state: TrashState): boolean => {
  if (!storage) return false;
  try {
    storage.setItem(TRASH_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
};

export interface TrashStore {
  list: () => TrashEntry[];
  has: (id: string) => boolean;
  add: (entry: { id: string; meta: DocumentMeta; deletedAt?: string }) => boolean;
  remove: (id: string) => void;
  restore: (id: string) => Promise<boolean>;
  purge: (id: string) => Promise<boolean>;
  sweep: () => Promise<void>;
  clear: () => void;
}

// a sweep can be triggered from the library and the launcher on the same load;
// sharing the in-flight run keeps them from racing the pointer writes
const sweeps = new WeakMap<StorageLike, Promise<void>>();

export const trashFor = (storage: StorageLike | null, documents: DocumentsStore): TrashStore => {
  const find = (id: string): TrashEntry | null =>
    readTrash(storage).entries.find((entry) => entry.id === id) ?? null;

  const remove = (id: string) => {
    const current = readTrash(storage);
    const entries = current.entries.filter((entry) => entry.id !== id);
    if (entries.length === current.entries.length) return;
    writeTrash(storage, { version: 1, entries, evicted: current.evicted });
  };

  const sweep = async () => {
    if (!storage) return;
    const state = readTrash(storage);
    if (state.entries.length === 0 && state.evicted.length === 0) return;
    const now = Date.now();
    let changed = false;

    // content dropped by the ten-entry cap: purge it, or keep the id so the
    // next sweep retries
    const remainingEvicted: string[] = [];
    for (const id of state.evicted) {
      if (documents.meta(id)) {
        // a live document owns its content now
        changed = true;
        continue;
      }
      if (await documents.purge(id)) {
        changed = true;
        continue;
      }
      remainingEvicted.push(id);
    }

    const kept: TrashEntry[] = [];
    for (const entry of state.entries) {
      const age = now - Date.parse(entry.deletedAt);
      // a delete in progress: the pointer is written before the index entry
      // is removed, so a sweep from another tab must not mistake it for a
      // resurrected document
      if (age < TRASH_SETTLE_MS) {
        if ((await documents.readText(entry.id)) !== null) kept.push(entry);
        else changed = true;
        continue;
      }
      // a live write (another tab, or the back button) resurrects the id;
      // never purge content that a live document still owns
      if (documents.meta(entry.id)) {
        changed = true;
        continue;
      }
      if (age > TRASH_TTL_MS) {
        // a failed purge keeps the pointer so the next sweep can retry
        if (await documents.purge(entry.id)) changed = true;
        else kept.push(entry);
        continue;
      }
      if ((await documents.readText(entry.id)) === null) {
        changed = true;
        continue;
      }
      kept.push(entry);
    }

    if (
      changed ||
      kept.length !== state.entries.length ||
      remainingEvicted.length !== state.evicted.length
    ) {
      writeTrash(storage, { version: 1, entries: kept, evicted: remainingEvicted });
    }
  };

  const runSweep = (): Promise<void> => {
    if (!storage) return Promise.resolve();
    const running = sweeps.get(storage);
    if (running) return running;
    const run = sweep().finally(() => {
      if (sweeps.get(storage) === run) sweeps.delete(storage);
    });
    sweeps.set(storage, run);
    return run;
  };

  return {
    list: () => [...readTrash(storage).entries].reverse(),
    has: (id) => find(id) !== null,
    add({ id, meta, deletedAt = new Date().toISOString() }) {
      const current = readTrash(storage);
      const entries = current.entries.filter((entry) => entry.id !== id);
      entries.push({ id, meta, deletedAt });
      entries.sort((left, right) => Date.parse(left.deletedAt) - Date.parse(right.deletedAt));
      const kept = entries.slice(-MAX_TRASH);
      const keptIds = new Set(kept.map((entry) => entry.id));
      const evicted = [
        ...new Set([...current.evicted, ...entries.slice(0, -MAX_TRASH).map((entry) => entry.id)]),
      ].filter((evictedId) => !keptIds.has(evictedId) && evictedId !== id);
      return writeTrash(storage, { version: 1, entries: kept, evicted });
    },
    remove,
    async restore(id) {
      const entry = find(id);
      if (!entry) return false;
      // the content may have been evicted; do not list a document that
      // cannot be opened
      if ((await documents.readText(id)) === null) {
        remove(id);
        return false;
      }
      if (!documents.readmit(id, entry.meta)) return false;
      remove(id);
      return true;
    },
    async purge(id) {
      if (!find(id)) return false;
      // pointer last: a failed purge must stay retryable, not orphan the text
      if (!(await documents.purge(id))) return false;
      remove(id);
      return true;
    },
    sweep: runSweep,
    clear() {
      if (!storage) return;
      try {
        storage.removeItem(TRASH_KEY);
      } catch {
        // best effort
      }
    },
  };
};
