import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Editor } from "@tiptap/react";
import type { Schema } from "@tiptap/pm/model";

import { useAppEnvironment } from "@/components/app-environment-context";
import { createDocumentSession } from "@/lib/document-session";
import type {
  DocumentAdapter,
  DocumentSession,
  DocumentSessionSnapshot,
} from "@/lib/document-session";
import { editorFacts } from "@/lib/editor-facts";
import type { SessionSeed } from "@/lib/editor-session";
import { requestPersistentStorage } from "@/lib/storage-persist";
import type { VersionKind } from "@/lib/versions";

// The TipTap adapter at the session's edge: the session core never sees an
// editor type, only these five methods.
export const editorDocumentAdapter = (editor: Editor): DocumentAdapter => ({
  getText: () => editorFacts(editor.state).raw,
  getJSON: () => editor.getJSON(),
  setContent: (content, options) => editor.commands.setContent(content, options),
  on: (event, handler) => editor.on(event, handler),
  off: (event, handler) => editor.off(event, handler),
});

const EMPTY_SNAPSHOT: DocumentSessionSnapshot = {
  starred: false,
  versionRevision: 0,
  savedTitle: "",
};

export interface UseDocumentSessionOptions {
  // null until the editor exists; the session is created once it does
  document: DocumentAdapter | null;
  seed: SessionSeed;
  // the raw text as the editor now reads it; drives version capture
  raw: string;
  schema: Schema;
  onCaptured?: (kind: VersionKind) => void;
  onFailed?: () => void;
  onSaved?: () => void;
  onSaveError?: () => void;
  onForked?: (newDocId: string) => void;
}

export interface DocumentSessionBinding {
  session: DocumentSession | null;
  snapshot: DocumentSessionSnapshot;
  title: string;
  changeTitle: (value: string) => void;
  commitTitle: () => void;
}

// Ties one document session to the editor's lifetime: the stateful core is
// editor-free and React-free, and this hook only gives it the environment and
// keeps the title input and the observable snapshot in React state.
export const useDocumentSession = ({
  document,
  seed,
  raw,
  schema,
  onCaptured,
  onFailed,
  onSaved,
  onSaveError,
  onForked,
}: UseDocumentSessionOptions): DocumentSessionBinding => {
  const { storage, backend, documents, versions, presence } = useAppEnvironment();
  const [initialTitle] = useState(() => documents.meta(seed.docId)?.title ?? "");
  const [title, setTitle] = useState(initialTitle);
  const persistedRef = useRef(false);

  const session = useMemo(() => {
    if (!document) return null;
    return createDocumentSession({
      docId: seed.docId,
      revision: seed.revision === "" ? null : seed.revision,
      storage,
      backend,
      schema,
      documents,
      versions,
      document,
      baseline: seed.indexed,
      initialTitle,
      fallbackText: seed.text,
      starred: seed.starred,
      presence,
    });
  }, [
    document,
    seed.docId,
    seed.revision,
    seed.indexed,
    seed.starred,
    seed.text,
    initialTitle,
    schema,
    storage,
    backend,
    documents,
    versions,
    presence,
  ]);

  // callbacks update without recreating the session, so callers may pass
  // inline functions; the first successful body save asks for persistent
  // storage once
  useEffect(() => {
    if (!session) return;
    session.setCallbacks({
      onCaptured,
      onFailed,
      onForked,
      onSaved: () => {
        if (!persistedRef.current) {
          persistedRef.current = true;
          void requestPersistentStorage();
        }
        onSaved?.();
      },
      onSaveError,
    });
  }, [session, onCaptured, onFailed, onSaved, onSaveError, onForked]);

  useEffect(() => {
    if (!session) return;
    session.start();
    return () => session.detach();
  }, [session]);

  useEffect(() => {
    if (!session) return;
    session.noteText(raw);
  }, [session, raw]);

  const subscribe = useCallback(
    (onChange: () => void) => (session ? session.subscribe(onChange) : () => {}),
    [session],
  );
  const getSnapshot = useCallback(
    () => (session ? session.getSnapshot() : EMPTY_SNAPSHOT),
    [session],
  );
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  const changeTitle = useCallback(
    (value: string) => {
      setTitle(value);
      session?.setTitle(value);
    },
    [session],
  );
  const commitTitle = useCallback(() => {
    if (!session) return;
    const result = session.flushTitle();
    if (result.ok) setTitle(result.title);
  }, [session]);

  return useMemo(
    () => ({ session, snapshot, title, changeTitle, commitTitle }),
    [session, snapshot, title, changeTitle, commitTitle],
  );
};
