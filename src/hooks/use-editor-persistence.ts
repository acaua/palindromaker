import { useCallback, useEffect, useRef, useState } from "react";

import { docKey } from "@/lib/documents";
import { createPersistence } from "@/lib/persistence";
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
    storage,
    schema,
    docId,
    getText,
    onSaved,
  }: StoreContext & { docId: string; getText: () => string; onSaved?: () => void },
): { conflict: boolean; resolveConflict: (choice: ConflictChoice) => void } => {
  const [conflict, setConflict] = useState(false);
  const persistenceRef = useRef<Persistence | null>(null);

  useEffect(() => {
    if (!editor) return;
    const handle = createPersistence(editor, {
      storage,
      schema,
      key: docKey(docId),
      getText,
      onSaved,
      onConflict: () => setConflict(true),
    });
    persistenceRef.current = handle;
    return () => {
      handle.detach();
      persistenceRef.current = null;
    };
  }, [editor, storage, schema, docId, getText, onSaved]);

  const resolveConflict = useCallback((choice: ConflictChoice) => {
    persistenceRef.current?.resolveConflict(choice);
    setConflict(false);
  }, []);

  return { conflict, resolveConflict };
};
