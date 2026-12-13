import type { AppEnvironment } from "@/lib/app-environment";
import { clearJournal, readJournal } from "@/lib/journal";
import { letterCountOf, readsBothWays } from "@/lib/letters";
import { revisionOfRaw } from "@/lib/stored-document";

// Create a document that is not in the library yet (the launcher's sample or
// the library's New). The previous pending document is removed only when it
// never got an index entry and has no readable text; an in-flight save or an
// interrupted journal is indexed instead of silently deleted.
export const createLocalDocument = async (
  environment: AppEnvironment,
  text: string,
): Promise<string | null> => {
  const { documents, prefs, storage, backend } = environment;
  const previous = prefs.read();
  if (previous.pendingDocId && !documents.meta(previous.pendingDocId)) {
    const journal = readJournal(storage, previous.pendingDocId);
    let previousText = journal
      ? journal.stored.text
      : await documents.readText(previous.pendingDocId);
    if (journal) {
      const current = revisionOfRaw(await backend.readDoc(previous.pendingDocId));
      const written = await backend.writeDoc(
        previous.pendingDocId,
        JSON.stringify(journal.stored),
        current,
      );
      if (written !== "ok") previousText = await documents.readText(previous.pendingDocId);
      else clearJournal(storage, previous.pendingDocId);
    }
    if (previousText !== null && letterCountOf(previousText) > 0) {
      documents.updateFromEditor(previous.pendingDocId, {
        text: previousText,
        isPalindrome: readsBothWays(previousText),
      });
    } else if (!journal) {
      await documents.remove(previous.pendingDocId);
    }
  }
  // the page the user is leaving stays in the library even when the cap is
  // reached, so a New document cannot evict the one still on screen
  const id = await documents.create({ text, index: false, protectId: previous.lastDocId });
  if (!id) return null;
  prefs.write({ lastDocId: id, pendingDocId: id });
  return id;
};
