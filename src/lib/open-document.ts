import type { AppEnvironment } from "@/lib/app-environment";

// Create a document that is not in the library yet (the launcher's sample or
// the library's New). The previous pending document is removed when it never
// got an index entry, so untouched samples do not pile up unseen.
export const createLocalDocument = async (
  environment: AppEnvironment,
  text: string,
): Promise<string | null> => {
  const { documents, prefs } = environment;
  const previous = prefs.read();
  if (previous.pendingDocId && !documents.meta(previous.pendingDocId)) {
    await documents.remove(previous.pendingDocId);
  }
  // the page the user is leaving stays in the library even when the cap is
  // reached, so a New document cannot evict the one still on screen
  const id = await documents.create({ text, index: false, protectId: previous.lastDocId });
  if (!id) return null;
  prefs.write({ lastDocId: id, pendingDocId: id });
  return id;
};
