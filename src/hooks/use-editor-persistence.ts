import { useCallback, useEffect, useRef, useState } from "react";

import type { ContentBackend } from "@/lib/content-backend";
import { createPersistence } from "@/lib/persistence";
import { requestPersistentStorage } from "@/lib/storage-persist";
import type {
  ConflictChoice,
  Persistence,
  PersistenceEditor,
  StoreContext,
} from "@/lib/persistence";

// Ties one document's persistence to the editor's lifetime and turns the
// cross-tab conflict into component state. The key is per document, so two
// tabs editing different documents never conflict.
export const useEditorPersistence = (
  editor: PersistenceEditor | null,
  {
    backend,
    storage,
    schema,
    docId,
    revision,
    getText,
    onSaved,
    onSaveError,
  }: StoreContext & {
    backend: ContentBackend;
    docId: string;
    revision: string | null;
    getText: () => string;
    onSaved?: () => void;
    onSaveError?: () => void;
  },
): { conflict: boolean; resolveConflict: (choice: ConflictChoice) => void } => {
  const [conflict, setConflict] = useState(false);
  const persistenceRef = useRef<Persistence | null>(null);
  const persistedRef = useRef(false);

  // Ask once, after the first successful write, not at mount: the request is
  // tied to the user having real content in this origin.
  const handleSaved = useCallback(() => {
    if (!persistedRef.current) {
      persistedRef.current = true;
      void requestPersistentStorage();
    }
    onSaved?.();
  }, [onSaved]);

  useEffect(() => {
    if (!editor) return;
    const handle = createPersistence(editor, {
      backend,
      storage,
      schema,
      docId,
      revision,
      getText,
      onSaved: handleSaved,
      onSaveError,
      onConflict: () => setConflict(true),
    });
    persistenceRef.current = handle;
    return () => {
      handle.detach();
      persistenceRef.current = null;
    };
  }, [editor, backend, storage, schema, docId, revision, getText, handleSaved, onSaveError]);

  const resolveConflict = useCallback((choice: ConflictChoice) => {
    persistenceRef.current?.resolveConflict(choice);
    setConflict(false);
  }, []);

  return { conflict, resolveConflict };
};
