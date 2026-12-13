import type { JSONContent } from "@tiptap/core";
import type { Schema } from "@tiptap/pm/model";

import type { ContentBackend } from "@/lib/content-backend";
import { clearConflictCopy, writeConflictCopy } from "@/lib/conflict-recovery";
import { docRevisionKey } from "@/lib/content-keys";
import { clearJournal, clearJournalIfMatches, readJournal, writeJournal } from "@/lib/journal";
import { localId } from "@/lib/local-id";
import { STORED_DOCUMENT_VERSION, readStoredDocument } from "@/lib/stored-document";
import type { StoredDocument } from "@/lib/stored-document";
import type { StorageLike } from "@/lib/storage";

export { readStoredDocument };
export type { StoredDocument };

export interface PersistenceEditor {
  getJSON: () => JSONContent;
  commands: {
    setContent: (content: JSONContent, options?: { emitUpdate?: boolean }) => boolean;
  };
  on: (event: "update" | "destroy", handler: () => void) => unknown;
  off: (event: "update" | "destroy", handler: () => void) => unknown;
}

export type ConflictChoice = "theirs" | "mine";

export interface StoreContext {
  storage: StorageLike | null;
  schema: Schema;
}

interface PersistenceOptions extends StoreContext {
  backend: ContentBackend;
  docId: string;
  // the record's revision at mount; the first save compares against it
  revision: string | null;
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

// Saves one document through the content backend: debounced on updates,
// flushed on destroy/unload/tab-hide. The record revision is the concurrency
// token: the backend compares it and writes in one IndexedDB transaction, so
// two tabs cannot both win. The localStorage journal is written
// synchronously before the write so a page that goes away mid-write can
// recover the last save.
export const createPersistence = (
  editor: PersistenceEditor,
  {
    backend,
    docId,
    revision,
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
  let syncedWith: string | null = revision;
  let editedHere = false;
  let conflicted = false;
  let inFlight = false;
  let queued = false;

  // The losing side of a conflict used to exist only in memory. Keep a
  // synchronous copy before the user decides, and refresh it on every save
  // attempt and whenever the page hides.
  const rememberMine = () => {
    writeConflictCopy(storage, docId, { text: getText(), doc: editor.getJSON() });
  };

  const raiseConflict = () => {
    rememberMine();
    queued = false;
    if (conflicted) return;
    conflicted = true;
    onConflict?.();
  };

  const adopt = (stored: StoredDocument) => {
    // emitUpdate: false — the content now matches storage
    editor.commands.setContent(stored.doc, { emitUpdate: false });
    syncedWith = stored.revision;
    editedHere = false;
    conflicted = false;
    queued = false;
    clearConflictCopy(storage, docId);
    if (readJournal(storage, docId)) clearJournal(storage, docId);
  };

  const save = () => {
    if (conflicted) {
      // refresh the recovery copy with the text typed after the conflict
      rememberMine();
      return;
    }
    if (inFlight) {
      // the latest text will be saved when the current write lands
      queued = true;
      return;
    }
    const at = new Date().toISOString();
    const next = localId();
    const stored: StoredDocument = {
      version: STORED_DOCUMENT_VERSION,
      revision: next,
      text: getText(),
      doc: editor.getJSON(),
    };
    const base = syncedWith;
    // synchronous, before any await: this is what survives the tab closing
    writeJournal(storage, docId, { id: docId, at, base, next, stored });
    inFlight = true;
    void backend
      .writeDoc(docId, JSON.stringify(stored), base)
      .then((result) => {
        inFlight = false;
        if (result === "conflict") {
          raiseConflict();
          return;
        }
        if (result === "failed") {
          onSaveError?.();
          queued = false;
          return;
        }
        syncedWith = next;
        try {
          storage.setItem(revisionKey, next);
        } catch {
          onSaveError?.();
          queued = false;
          return;
        }
        clearJournalIfMatches(storage, docId, at);
        clearConflictCopy(storage, docId);
        onSaved?.();
        if (queued) {
          queued = false;
          save();
        }
      })
      .catch(() => {
        inFlight = false;
        queued = false;
        onSaveError?.();
      });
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
    if (editedHere || inFlight) {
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
    // Keep this tab's text, but rebase on whatever the other tab stored so
    // the CAS can succeed instead of immediately conflicting again.
    void readStoredDocument(backend, schema, docId).then((incoming) => {
      syncedWith = incoming?.revision ?? null;
      editedHere = true;
      scheduleSave();
    });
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
