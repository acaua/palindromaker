import type { JSONContent } from "@tiptap/core";

import type { AppEnvironment } from "@/lib/app-environment";
import { copyTitleOf, recoverySinkFor } from "@/lib/documents";
import type { DocumentMeta } from "@/lib/documents";
import { getUiLanguage, translate } from "@/lib/i18n";
import { readJournal } from "@/lib/journal";
import { letterCountOf } from "@/lib/letters";
import { localId } from "@/lib/local-id";
import { recoverStoredDocuments } from "@/lib/stored-write";

// Create a document that is not in the library yet (the launcher's new
// palindrome or the library's New). Anything an interrupted save left behind
// is finished first, through the same guarded recovery every other load runs:
// a stale journal is dropped instead of replayed over newer text, and a first
// edit whose save never finished joins the library instead of looking like an
// unindexed pending document. The previous pending document is removed only
// when it never got an index entry, has no readable text and has no journal —
// and only when no other live tab is editing it: a duplicated tab inherits
// this window's pointer, and the original tab's pending draft is not ours to
// remove.
export const createLocalDocument = async (
  environment: AppEnvironment,
  text: string,
): Promise<string | null> => {
  const { documents, prefs, storage, backend, windowSession, presence } = environment;
  const previous = prefs.read();
  const thisWindow = windowSession.read();
  await recoverStoredDocuments(
    { storage, backend },
    {
      onRecovered: recoverySinkFor(documents),
      isLiveElsewhere: (id) => presence.isLiveElsewhere(id),
    },
  );
  // Only this window's previous pending document may be cleaned up: another
  // window's empty draft is still open in its own editor, and a duplicated
  // tab inherits the pointer to a draft that is live in the original tab.
  if (
    thisWindow.pendingDocId &&
    !documents.meta(thisWindow.pendingDocId) &&
    !(await presence.isLiveElsewhere(thisWindow.pendingDocId))
  ) {
    // a journal that could not be replayed still holds the pending text
    const journalLeft = readJournal(storage, thisWindow.pendingDocId) !== null;
    const previousText = await documents.readText(thisWindow.pendingDocId);
    if (previousText !== null && letterCountOf(previousText) > 0) {
      documents.recordReading(thisWindow.pendingDocId, previousText);
    } else if (!journalLeft) {
      await documents.remove(thisWindow.pendingDocId);
    }
  }
  // the page the user is leaving stays in the library even when the cap is
  // reached, so a New document cannot evict the one still on screen
  const id = await documents.create({
    text,
    index: false,
    protectId: thisWindow.currentDocId ?? previous.lastDocId,
  });
  if (!id) return null;
  windowSession.write({ currentDocId: id, pendingDocId: id });
  prefs.write({ lastDocId: id, pendingDocId: id });
  return id;
};

// A new palindrome always starts blank; the editor offers an example and the
// last edited document below the card.
export const startNewDocument = (environment: AppEnvironment): Promise<string | null> =>
  createLocalDocument(environment, "");

// What a blank new palindrome offers to go back to: the document edited most
// recently, saved or not. A document with no letters has nothing to continue,
// and one open in another tab would only lead to the open-elsewhere card.
export const lastEditedDocument = async (
  { documents, presence }: Pick<AppEnvironment, "documents" | "presence">,
  currentId: string,
): Promise<DocumentMeta | null> => {
  const candidates = documents
    .index()
    .index.documents.filter((entry) => entry.id !== currentId && entry.letterCount > 0)
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  for (const entry of candidates) {
    if (!(await presence.isLiveElsewhere(entry.id))) return entry;
  }
  return null;
};

// Copy a stored reading into a fresh unstarred draft (the open-elsewhere
// card's "Open a copy"). The new id is claimed before the write so a recovery
// sweep elsewhere leaves its journal alone; the claim is released before the
// caller navigates, and the copy's own editor claims it on mount.
export const createCopyOfDocument = async (
  environment: Pick<AppEnvironment, "documents" | "presence">,
  source: { id: string; text: string; content: JSONContent },
): Promise<string | null> => {
  const { documents, presence } = environment;
  const newId = localId();
  const release = (await presence.claim(newId)) ?? (() => {});
  try {
    const created = await documents.createCopy({
      id: newId,
      text: source.text,
      doc: source.content,
      title: copyTitleOf(
        documents.meta(source.id)?.title ?? null,
        translate(getUiLanguage(), "copy.suffix"),
      ),
    });
    return created?.id ?? null;
  } finally {
    release();
  }
};
