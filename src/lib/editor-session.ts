import type { JSONContent } from "@tiptap/core";

import type { Schema } from "@tiptap/pm/model";

import type { ContentBackend } from "@/lib/content-backend";
import { documentsFor } from "@/lib/documents";
import type { PrefsStore } from "@/lib/prefs";
import type { StorageLike } from "@/lib/storage";

// What one document opens with, resolved once at mount: its TipTap content,
// the remembered toggles, and the star (the library's "saved" state). Pure
// over the injected stores, so the rules are testable without a browser.
export interface SessionSeed {
  docId: string;
  content: JSONContent;
  // the reading at mount: a pending document's title can index an accurate
  // meta without waiting on IndexedDB
  text: string;
  // the record revision the first save compares against
  revision: string;
  mirrorEnabled: boolean;
  finderOpen: boolean;
  starred: boolean;
  // true when the document is already in the library index at mount; a
  // pending document is not captured as a baseline version
  indexed: boolean;
}

export const openDocumentSession = async ({
  id,
  storage,
  schema,
  prefs,
  backend,
}: {
  id: string;
  prefs: PrefsStore;
  backend: ContentBackend;
  storage: StorageLike | null;
  schema: Schema;
}): Promise<SessionSeed | null> => {
  const documents = documentsFor(storage, backend);
  const stored = await documents.read(id, schema);
  if (!stored) return null;
  const preferences = prefs.read();
  const meta = documents.meta(id);
  return {
    docId: id,
    content: stored.doc,
    text: stored.text,
    revision: stored.revision,
    mirrorEnabled: preferences.mirrorEnabled,
    finderOpen: preferences.finderOpen,
    starred: meta?.starred ?? false,
    indexed: meta !== null,
  };
};

interface LocationLike {
  hash: string;
  pathname: string;
  search: string;
}

interface HistoryLike {
  replaceState: (data: unknown, title: string, url: string) => void;
}

// Consume a share fragment once it has been read: without this, reloading
// after the reader's "Edit this" would reopen the shared text instead of the
// document. replaceState (no history entry, no popstate, no scroll jump)
// keeps the switch invisible to the router.
export const clearShareFragment = (
  location: LocationLike = window.location,
  history: HistoryLike = window.history,
): void => {
  if (!location.hash) return;
  history.replaceState(null, "", location.pathname + location.search);
};
