import type { JSONContent } from "@tiptap/core";
import type { Schema } from "@tiptap/pm/model";

import type { ContentBackend } from "@/lib/content-backend";
import { clearConflictCopy, writeConflictCopy } from "@/lib/conflict-recovery";
import { docRevisionKey } from "@/lib/content-keys";
import { clearJournal, readJournal } from "@/lib/journal";
import { readStoredDocument, revisionOfRaw } from "@/lib/stored-document";
import type { StoredDocument } from "@/lib/stored-document";
import { writeStoredDocument } from "@/lib/stored-write";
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

// Where a conflicted tab rebases when it keeps its own text: the revision a
// compare-and-write lost to, or "re-read" when the conflict came from another
// tab's storage event and this tab never saw the losing write.
type RebaseTarget = { revision: string | null } | "re-read";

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

// Saves one document through the stored-write protocol: debounced on updates,
// flushed on destroy/unload/tab-hide. The record revision is the concurrency
// token: the protocol compares it and writes in one IndexedDB transaction, so
// two tabs cannot both win. Everything else here is the editor's side of a
// conflict — the losing copy kept for recovery, and the state the notice
// reads — not part of the write itself.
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
  // the key another tab writes when this document changed (the write itself
  // lives in stored-write; this is only the notification to listen for)
  const revisionKey = docRevisionKey(docId);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let syncedWith: string | null = revision;
  let editedHere = false;
  let conflicted = false;
  let inFlight = false;
  let queued = false;
  // Invalidates an async adopt (a storage-event read or choosing "theirs")
  // when a newer event, a local edit or a save starts. Without it, an
  // untouched-tab read that resolves after the user starts typing would
  // replace the keystroke and then lose it.
  let adoptToken = 0;
  // Where "keep mine" should rebase. It starts as a re-read so a conflict
  // raised before the first save still resolves against the record.
  let rebaseOn: RebaseTarget = "re-read";

  // The losing side of a conflict used to exist only in memory. Keep a
  // synchronous copy before the user decides, and refresh it on every save
  // attempt and whenever the page hides.
  const rememberMine = () => {
    writeConflictCopy(storage, docId, { text: getText(), doc: editor.getJSON() });
  };

  const raiseConflict = (rebase: RebaseTarget) => {
    adoptToken += 1;
    rebaseOn = rebase;
    rememberMine();
    queued = false;
    if (conflicted) return;
    conflicted = true;
    onConflict?.();
  };

  const adopt = (stored: StoredDocument) => {
    adoptToken += 1;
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
    inFlight = true;
    void writeStoredDocument(
      { storage, backend },
      { id: docId, text: getText(), doc: editor.getJSON(), base: syncedWith },
    )
      .then((result) => {
        inFlight = false;
        if (result.status === "conflict") {
          raiseConflict({ revision: result.currentRevision });
          return;
        }
        if (result.status !== "written") {
          onSaveError?.();
          queued = false;
          return;
        }
        syncedWith = result.stored.revision;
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
    adoptToken += 1;
    editedHere = true;
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(flush, delay);
  };

  // Adopt an incoming copy only if no newer event, local edit or save has
  // happened since the read started. A tab that started typing while the
  // read was pending must enter the conflict path instead of losing the
  // keystroke to the slower read.
  const adoptWhenStillUntouched = (stored: StoredDocument | null) => {
    if (editedHere || inFlight || conflicted) {
      if (!conflicted) raiseConflict("re-read");
      return;
    }
    if (stored) adopt(stored);
  };

  const handleStorage = (event: Event) => {
    if ((event as StorageEvent).key !== revisionKey) return;
    if (editedHere || inFlight || conflicted) {
      if (!conflicted) raiseConflict("re-read");
      return;
    }
    const token = ++adoptToken;
    void readStoredDocument(backend, schema, docId).then((incoming) => {
      if (token !== adoptToken) return;
      adoptWhenStillUntouched(incoming);
    });
  };

  const resolveConflict = (choice: ConflictChoice) => {
    conflicted = false;
    if (choice === "theirs") {
      clearJournal(storage, docId);
      // Discarding the local side makes this tab untouched again; a read
      // that resolves after new typing is invalidated by the token/check.
      editedHere = false;
      const token = ++adoptToken;
      void readStoredDocument(backend, schema, docId).then((incoming) => {
        if (token !== adoptToken) return;
        adoptWhenStillUntouched(incoming);
      });
      return;
    }
    // Keep this tab's text, but rebase on whatever the other tab stored so
    // the compare-and-write can succeed instead of conflicting again.
    const target = rebaseOn;
    void (async () => {
      syncedWith =
        target === "re-read" ? revisionOfRaw(await backend.readDoc(docId)) : target.revision;
      editedHere = true;
      scheduleSave();
    })();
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
