import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";

import { useAppEnvironment } from "@/components/app-environment-context";
import { useI18n } from "@/hooks/use-i18n";
import { recoverySinkFor } from "@/lib/documents";
import { clearShareFragment } from "@/lib/editor-session";
import { createLocalDocument } from "@/lib/open-document";
import { sampleContent } from "@/lib/sample";
import { readShareText } from "@/lib/share-link";
import { readFromParam } from "@/lib/source-doc";
import { recoverStoredDocuments } from "@/lib/stored-write";
import { trashFor } from "@/lib/trash";

// The home route is a launcher: it resolves (or creates) the document to
// edit, then hands off to /d/:id, where the editor actually mounts. A shared
// #t= fragment becomes a new document (or returns to `from`'s document when
// the reader came from the library); otherwise the last document opens.
export default function HomePage() {
  const environment = useAppEnvironment();
  const navigate = useNavigate();
  const { lang, t } = useI18n();
  // the launcher resolves asynchronously; read the latest language when it
  // actually creates the sample, not the one the effect closed over
  const langRef = useRef(lang);
  useEffect(() => {
    langRef.current = lang;
  }, [lang]);
  const [failed, setFailed] = useState(false);
  // StrictMode's double effect must not create two documents
  const startedRef = useRef(false);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    void (async () => {
      const { storage, prefs, documents, backend } = environment;
      // recover anything a save could not finish before choosing a document;
      // this updates the index too, so a recovered first edit is visible
      await recoverStoredDocuments(
        { storage, backend },
        { onRecovered: recoverySinkFor(documents) },
      );
      // expired trash is purged on the same load, before a document is chosen
      void trashFor(storage, documents).sweep();

      const shared = readShareText(window.location.hash);
      if (shared) {
        clearShareFragment();
        const from = readFromParam(window.location.search);
        if (from) {
          const text = await documents.readText(from);
          if (text !== null) {
            prefs.write({ lastDocId: from });
            void navigate({ to: "/d/$id", params: { id: from }, replace: true, search: {} });
            return;
          }
        }
        const id = await documents.create({ text: shared, index: true });
        if (!id) {
          setFailed(true);
          return;
        }
        prefs.write({ lastDocId: id, pendingDocId: "" });
        void navigate({ to: "/d/$id", params: { id }, replace: true, search: {} });
        return;
      }

      const last = prefs.read().lastDocId;
      if (last) {
        const text = await documents.readText(last);
        if (text !== null) {
          prefs.write({ lastDocId: last });
          void navigate({ to: "/d/$id", params: { id: last }, replace: true, search: {} });
          return;
        }
      }

      // no pointer: the most recently updated document
      const recent = [...documents.index().index.documents].sort(
        (left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt),
      )[0];
      const candidate = recent?.id;
      if (candidate) {
        const text = await documents.readText(candidate);
        if (text !== null) {
          prefs.write({ lastDocId: candidate });
          void navigate({ to: "/d/$id", params: { id: candidate }, replace: true, search: {} });
          return;
        }
      }

      const id = await createLocalDocument(environment, sampleContent(langRef.current));
      if (!id) {
        setFailed(true);
        return;
      }
      void navigate({ to: "/d/$id", params: { id }, replace: true, search: {} });
    })();
  }, [environment, navigate]);

  return (
    <main className="flex flex-1 items-center justify-center bg-paper p-6">
      <p role={failed ? "alert" : "status"} className="text-sm text-gray-500">
        {failed ? t("home.failed") : t("home.opening")}
      </p>
    </main>
  );
}
