import type { DocumentsStore } from "@/lib/documents";
import { appendOutcome } from "@/lib/versions";
import type { AppendOutcome, VersionsStore } from "@/lib/versions";

// Saving a palindrome is two writes: star the document, then keep the reading
// as a pinned version. The star goes first because it is the user's action and
// the cheap, synchronous one — navigating away right after the click must not
// lose it. A pin failure never costs the star; the document is still added to
// the library, with a warning.
export interface SaveDocumentResult {
  starred: boolean;
  kept: AppendOutcome;
}

export const saveDocument = async (
  { documents, versions }: { documents: DocumentsStore; versions: VersionsStore },
  { id, text }: { id: string; text?: string },
): Promise<SaveDocumentResult> => {
  const starred = await documents.setStarred(id, true);
  // the editor passes its live text; the library lets the stored copy speak
  const current = text ?? (await documents.readText(id));
  let kept: AppendOutcome = "skipped";
  if (starred && current !== null) {
    const result = await versions.append(id, { text: current, kind: "manual", pinned: true });
    kept = appendOutcome(result);
    if (result.appended) {
      documents.updateVersionMeta(id, { count: result.count, bytes: result.bytes });
    }
  }
  return { starred, kept };
};
