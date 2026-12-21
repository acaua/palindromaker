import type { AppEnvironment } from "@/lib/app-environment";
import { recoverySinkFor } from "@/lib/documents";
import { readJournal } from "@/lib/journal";
import { letterCountOf } from "@/lib/letters";
import { recoverStoredDocuments } from "@/lib/stored-write";

// Create a document that is not in the library yet (the launcher's sample or
// the library's New). Anything an interrupted save left behind is finished
// first, through the same guarded recovery every other load runs: a stale
// journal is dropped instead of replayed over newer text, and a first edit
// whose save never finished joins the library instead of looking like an
// unindexed pending document. The previous pending document is removed only
// when it never got an index entry and has no readable text and no journal.
export const createLocalDocument = async (
  environment: AppEnvironment,
  text: string,
): Promise<string | null> => {
  const { documents, prefs, storage, backend, windowSession } = environment;
  const previous = prefs.read();
  const thisWindow = windowSession.read();
  await recoverStoredDocuments({ storage, backend }, { onRecovered: recoverySinkFor(documents) });
  // Only this window's previous pending document may be cleaned up: another
  // window's empty draft is still open in its own editor.
  if (thisWindow.pendingDocId && !documents.meta(thisWindow.pendingDocId)) {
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
