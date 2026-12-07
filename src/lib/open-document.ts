import type { AppEnvironment } from "@/lib/app-environment";

// Create a document that is not in the library yet (the launcher's sample or
// the library's New). The previous pending document is removed when it never
// got an index entry, so untouched samples do not pile up unseen.
export const createLocalDocument = (environment: AppEnvironment, text: string): string => {
  const { documents, prefs } = environment;
  const pending = prefs.read().pendingDocId;
  if (pending && !documents.meta(pending)) documents.remove(pending);
  const id = documents.create({ text, index: false });
  prefs.write({ lastDocId: id, pendingDocId: id });
  return id;
};
