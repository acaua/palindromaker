import type { JSONContent } from "@tiptap/core";
import type { Schema } from "@tiptap/pm/model";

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
  key: string;
  // the raw reading at save time; the document key stores both the text the
  // reader/library use and the TipTap JSON the editor needs
  getText: () => string;
  delay?: number;
  onConflict?: () => void;
  onSaved?: () => void;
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

export const readStoredDocument = (
  storage: Pick<Storage, "getItem"> | null,
  schema: Schema,
  key: string,
): StoredDocument | null => {
  if (!storage) return null;
  const raw = readRaw(storage, key);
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

// Saves one document to its own key: debounced on updates, flushed on
// destroy/unload/tab-hide. Cross-tab rules are the same as the old single
// document: an untouched tab adopts silently; an edited tab never overwrites
// a version it has not seen.
export const createPersistence = (
  editor: PersistenceEditor,
  {
    storage,
    schema,
    key,
    getText,
    delay = 500,
    onConflict,
    onSaved,
    storageEvents = typeof window === "undefined" ? null : window,
  }: PersistenceOptions,
): Persistence => {
  if (!storage) return { detach: () => {}, resolveConflict: () => {} };

  let timer: ReturnType<typeof setTimeout> | undefined;
  let syncedWith = readRaw(storage, key);
  let editedHere = false;
  let conflicted = false;

  const raiseConflict = () => {
    if (conflicted) return;
    conflicted = true;
    onConflict?.();
  };

  const adopt = (stored: StoredDocument) => {
    // emitUpdate: false — the content now matches storage
    editor.commands.setContent(stored.doc, { emitUpdate: false });
    syncedWith = readRaw(storage, key);
    editedHere = false;
    conflicted = false;
  };

  const save = () => {
    if (readRaw(storage, key) !== syncedWith) {
      raiseConflict();
      return;
    }
    const json = JSON.stringify({ version: 1, text: getText(), doc: editor.getJSON() });
    try {
      storage.setItem(key, json);
      syncedWith = json;
      onSaved?.();
    } catch {
      // storage full or blocked: best effort, keep editing
    }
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
    if ((event as StorageEvent).key !== key) return;
    const incoming = readStoredDocument(storage, schema, key);
    if (!incoming) return;
    if (editedHere) {
      raiseConflict();
      return;
    }
    adopt(incoming);
  };

  const resolveConflict = (choice: ConflictChoice) => {
    conflicted = false;
    if (choice === "theirs") {
      const incoming = readStoredDocument(storage, schema, key);
      if (incoming) adopt(incoming);
      return;
    }
    syncedWith = readRaw(storage, key);
    scheduleSave();
  };

  const handleUnload = () => flush();
  const handleVisibilityChange = () => {
    if (document.visibilityState === "hidden") flush();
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
    },
    resolveConflict,
  };
};
