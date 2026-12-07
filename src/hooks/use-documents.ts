import { useCallback, useEffect, useReducer } from "react";

import { useAppEnvironment } from "@/components/app-environment-context";
import { DOCS_INDEX_KEY } from "@/lib/documents";
import type { DocumentsIndex } from "@/lib/documents";
import { schema } from "@/lib/editor-schema";
import { migrateStorage } from "@/lib/migrate";

// The library's data: the index, read on mount and after every mutation,
// following the other tab's saves through the storage event.
export interface DocumentsView {
  index: DocumentsIndex;
  corrupt: boolean;
  raw: string | null;
  refresh: () => void;
}

export const useDocuments = (): DocumentsView => {
  const { documents, storage } = useAppEnvironment();
  // the index is read during render; the revision is what re-renders after a
  // mutation, a storage event, or the migration
  const [, bump] = useReducer((value: number, _action: void) => value + 1, 0);
  const refresh = useCallback(() => bump(), [bump]);

  // a direct load of /saved must migrate too, not only the home launcher
  useEffect(() => {
    const result = migrateStorage(storage, schema);
    if (result.migrated) bump();
  }, [storage, bump]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === DOCS_INDEX_KEY) refresh();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [refresh]);

  const view = documents.index();
  return { index: view.index, corrupt: view.corrupt, raw: view.raw, refresh };
};
