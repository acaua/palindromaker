import { useCallback, useEffect, useReducer, useRef, useSyncExternalStore } from "react";

import { useAppEnvironment } from "@/components/app-environment-context";
import { DOCS_INDEX_KEY, recoverySinkFor } from "@/lib/documents";
import type { DocumentsIndex } from "@/lib/documents";
import { recoverStoredDocuments } from "@/lib/stored-write";
import { onIndexChanged } from "@/lib/store-events";
import { readRaw } from "@/lib/storage";

// The library's data: the index, read during render and watched through both
// the cross-tab storage event and the same-tab store event. useSyncExternalStore
// closes the gap between a render and its subscription, so an index write that
// lands while the page is mounting is never missed.
export interface DocumentsView {
  index: DocumentsIndex;
  corrupt: boolean;
  raw: string | null;
  refresh: () => void;
}

export const useDocuments = (): DocumentsView => {
  const { documents, storage, backend, presence } = useAppEnvironment();
  const startedRef = useRef(false);
  const [, bump] = useReducer((value: number) => value + 1, 0);
  const refresh = useCallback(() => bump(), [bump]);

  const subscribe = useCallback((onChange: () => void) => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === DOCS_INDEX_KEY) onChange();
    };
    window.addEventListener("storage", onStorage);
    const unsubscribe = onIndexChanged(onChange);
    return () => {
      window.removeEventListener("storage", onStorage);
      unsubscribe();
    };
  }, []);

  const getSnapshot = useCallback(() => readRaw(storage, DOCS_INDEX_KEY), [storage]);
  useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  // a direct load of /saved must recover too, not only the home launcher.
  // The ref guard keeps StrictMode's double effect from starting a second run.
  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    void recoverStoredDocuments(
      { storage, backend },
      {
        onRecovered: recoverySinkFor(documents),
        isLiveElsewhere: (id) => presence.isLiveElsewhere(id),
      },
    );
  }, [storage, backend, documents, presence]);

  // raw is read by useSyncExternalStore, so an index change (same tab or
  // another) re-renders here; the read itself is cheap and brings the parsed
  // view up to date
  const view = documents.index();
  return { index: view.index, corrupt: view.corrupt, raw: view.raw, refresh };
};
