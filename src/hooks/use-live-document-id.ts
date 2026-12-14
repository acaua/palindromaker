import { useSyncExternalStore } from "react";

import { liveDocumentId, subscribeLiveDocument } from "@/lib/live-document";

// The header's view of the document route: null while loading, missing or
// deleted, so brand/Editor fall back to `/`; the id once a real session is
// mounted (pending and blocked-storage sessions included).
export const useLiveDocumentId = (): string | null =>
  useSyncExternalStore(subscribeLiveDocument, liveDocumentId, () => null);
