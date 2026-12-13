import type { JSONContent } from "@tiptap/core";
import type { Schema } from "@tiptap/pm/model";

import type { ContentBackend } from "@/lib/content-backend";
import { clearConflictCopy, writeConflictCopy } from "@/lib/conflict-recovery";
import { docRevisionKey } from "@/lib/content-keys";
import { clearJournal, clearJournalIfMatches, readJournal, writeJournal } from "@/lib/journal";
import { localId } from "@/lib/local-id";
import { readRaw } from "@/lib/storage";
import type { StorageLike } from "@/lib/storage";

// The legacy single-document key, read once by the migration and left alone
// afterwards as a rollback path.
export const LEGACY_DOC_KEY = "palindromaker:doc:v1";

export interface PersistenceEditor {
  getJSON: () => JSONContent;
  commands: {
    setContent: (content: JSONContent, options?: { emitUpdate?: boolean }) => boolean;
  };
  on: (event: "update" | "destroy", handler: () => void) => unknown;
  off: (event: "update" | "destroy", handler: () => void) => unknown;
}

export interface StoredDocument {
  version: 1;
  text: string;
  doc: JSONContent;
}

export type ConflictChoice = "theirs" | "mine";

export interface StoreContext {
  storage: StorageLike | null;
  schema: Schema;
}

interface PersistenceOptions extends StoreContext {
  backend: ContentBackend;
  docId: string;
  // the raw reading at save time; the document store keeps both the text the
  // reader/library use and the TipTap JSON the editor needs
  getText: () => string;
  delay?: number;
  onConflict?: () => void;
  onSaved?: () => void;
  onSaveError?: () => void;
  storageEvents?: EventTarget | null;
}

export interface Persistence {
  detach: () => void;
  resolveConflict: (choice: ConflictChoice) => void;
}

const isStoredDocument = (value: unknown): value is StoredDocument => {
  if (typeof value !== "object" || value === null) return false;
  const stored = value as { version?: unknown; text?: unknown; doc?: unknown };
  if (stored.version !== 1 || typeof stored.text !== "string") return false;
  const doc = stored.doc as { type?: unknown; content?: unknown } | null;
  return !!doc && doc.type === "doc" && Array.isArray(doc.content);
};

export const readStoredDocument = async (
  backend: ContentBackend,
  schema: Schema,
  id: string,
): Promise<StoredDocument | null> => {
  const raw = await backend.readDoc(id);
  if (raw === null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isStoredDocument(parsed)) return null;
  try {
    // parseable JSON that the schema cannot represent would crash render
    schema.nodeFromJSON(parsed.doc).check();
  } catch {
    return null;
  }
  return parsed;
};

// Saves one document through the content backend: debounced on updates,
// flushed on destroy/unload/tab-hide. Cross-tab rules are the same as the old
// single document: an untouched tab adopts silently; an edited tab never
// overwrites a revision it has not seen. The localStorage journal is written
// synchronously before the IndexedDB write so a page that goes away mid-write
// can recover the last save.
export const createPersistence = (
  editor: PersistenceEditor,
  {
    backend,
    docId,
    storage,
    schema,
    getText,
    delay = 500,
    onConflict,
    onSaved,
    onSaveError,
    storageEvents = typeof window === "undefined" ? null : window,
  }: PersistenceOptions,
): Persistence => {
  if (!storage) return { detach: () => {}, resolveConflict: () => {} };
  const revisionKey = docRevisionKey(docId);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let syncedWith = readRaw(storage, revisionKey);
  let editedHere = false;
  let conflicted = false;
  let sequence = 0;

  // The losing side of a conflict used to exist only in memory. Keep a
  // synchronous copy before the user decides, and refresh it on every save
  // attempt and whenever the page hides.
  const rememberMine = () => {
    writeConflictCopy(storage, docId, { text: getText(), doc: editor.getJSON() });
  };

  const raiseConflict = () => {
    rememberMine();
    if (conflicted) return;
    conflicted = true;
    onConflict?.();
  };

  const adopt = (stored: StoredDocument) => {
    // emitUpdate: false — the content now matches storage
    editor.commands.setContent(stored.doc, { emitUpdate: false });
    syncedWith = readRaw(storage, revisionKey);
    editedHere = false;
    conflicted = false;
    clearConflictCopy(storage, docId);
    if (readJournal(storage, docId)) clearJournal(storage, docId);
  };

  const save = () => {
    if (readRaw(storage, revisionKey) !== syncedWith) {
      raiseConflict();
      return;
    }
    const at = new Date().toISOString();
    const stored: StoredDocument = {
      version: 1,
      text: getText(),
      doc: editor.getJSON(),
    };
    const json = JSON.stringify(stored);
    const base = syncedWith;
    const next = localId();
    // synchronous, before any await: this is what survives the tab closing
    writeJournal(storage, docId, { id: docId, at, base, next, stored });
    const current = ++sequence;
    void backend
      .writeDoc(docId, json)
      .then((ok) => {
        if (!ok) {
          onSaveError?.();
          return;
        }
        // a newer save owns the revision and the journal now
        if (current !== sequence) return;
        try {
          if (!storage) return;
          storage.setItem(revisionKey, next);
        } catch {
          onSaveError?.();
          return;
        }
        syncedWith = next;
        clearJournalIfMatches(storage, docId, at);
        clearConflictCopy(storage, docId);
        onSaved?.();
      })
      .catch(() => onSaveError?.());
  };

  const flush = () => {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
    save();
  };

  const scheduleSave = () => {
    editedHere = true;
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(flush, delay);
  };

  const handleStorage = (event: Event) => {
    if ((event as StorageEvent).key !== revisionKey) return;
    if (editedHere) {
      raiseConflict();
      return;
    }
    void readStoredDocument(backend, schema, docId).then((incoming) => {
      if (incoming) adopt(incoming);
    });
  };

  const resolveConflict = (choice: ConflictChoice) => {
    conflicted = false;
    if (choice === "theirs") {
      clearJournal(storage, docId);
      void readStoredDocument(backend, schema, docId).then((incoming) => {
        if (incoming) adopt(incoming);
      });
      return;
    }
    syncedWith = readRaw(storage, revisionKey);
    scheduleSave();
  };

  const rememberIfConflicted = () => {
    if (conflicted) rememberMine();
  };

  const handleUnload = () => {
    flush();
    rememberIfConflicted();
  };
  const handleVisibilityChange = () => {
    if (document.visibilityState === "hidden") {
      flush();
      rememberIfConflicted();
    }
  };

  editor.on("update", scheduleSave);
  editor.on("destroy", flush);
  storageEvents?.addEventListener("storage", handleStorage);
  if (typeof window !== "undefined") {
    window.addEventListener("beforeunload", handleUnload);
  }
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", handleVisibilityChange);
  }

  return {
    detach: () => {
      editor.off("update", scheduleSave);
      editor.off("destroy", flush);
      storageEvents?.removeEventListener("storage", handleStorage);
      if (typeof window !== "undefined") {
        window.removeEventListener("beforeunload", handleUnload);
      }
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", handleVisibilityChange);
      }
      flush();
      rememberIfConflicted();
    },
    resolveConflict,
  };
};
