import { useCallback, useEffect, useReducer, useRef, useSyncExternalStore } from "react";

import { useAppEnvironment } from "@/components/app-environment-context";
import { DOCS_INDEX_KEY } from "@/lib/documents";
import type { DocumentsIndex } from "@/lib/documents";
import { schema } from "@/lib/editor-schema";
import { recoverJournals } from "@/lib/journal";
import { migrateStorage } from "@/lib/migrate";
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
  const { documents, storage, backend } = useAppEnvironment();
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

  // a direct load of /saved must recover and migrate too, not only the home
  // launcher. The ref guard keeps StrictMode's double effect (and a Home ->
  // /saved navigation that overlaps the launcher's run) from starting a
  // second migration; migrateStorage also has an in-flight lock.
  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    void (async () => {
      await recoverJournals(storage, backend, documents);
      const result = await migrateStorage(storage, schema, backend);
      if (result.migrated) bump();
    })();
  }, [storage, backend, documents, bump]);

  // raw is read by useSyncExternalStore, so an index change (same tab or
  // another) re-renders here; the read itself is cheap and brings the parsed
  // view up to date
  const view = documents.index();
  return { index: view.index, corrupt: view.corrupt, raw: view.raw, refresh };
};
