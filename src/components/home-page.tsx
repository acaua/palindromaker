import { useEffect, useRef } from "react";
import { useNavigate } from "@tanstack/react-router";

import { useAppEnvironment } from "@/components/app-environment-context";
import { useI18n } from "@/hooks/use-i18n";
import { clearShareFragment } from "@/lib/editor-session";
import { schema } from "@/lib/editor-schema";
import { migrateStorage } from "@/lib/migrate";
import { createLocalDocument } from "@/lib/open-document";
import { sampleContent } from "@/lib/sample";
import { readShareText } from "@/lib/share-link";
import { readFromParam } from "@/lib/source-doc";

// The home route is a launcher: it resolves (or creates) the document to
// edit, then hands off to /d/:id, where the editor actually mounts. A shared
// #t= fragment becomes a new document; otherwise the last document opens.
export default function HomePage() {
  const environment = useAppEnvironment();
  const navigate = useNavigate();
  const { t } = useI18n();
  // StrictMode's double effect must not create two documents
  const startedRef = useRef(false);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    const { storage, prefs, uiLanguage, documents } = environment;
    const migration = migrateStorage(storage, schema);

    const shared = readShareText(window.location.hash);
    if (shared) {
      clearShareFragment();
      // arriving from the library's Read action: return to the document the
      // text came from instead of creating another copy on every Edit this
      const from = readFromParam(window.location.search);
      if (from && documents.readText(from) !== null) {
        prefs.write({ lastDocId: from });
        void navigate({ to: "/d/$id", params: { id: from }, replace: true, search: {} });
        return;
      }
      const id = documents.create({ text: shared, index: true });
      prefs.write({ lastDocId: id, pendingDocId: "" });
      void navigate({ to: "/d/$id", params: { id }, replace: true, search: {} });
      return;
    }

    const last = prefs.read().lastDocId;
    const candidate = last && documents.readText(last) !== null ? last : migration.firstDocId;
    if (candidate !== null && candidate !== undefined && documents.readText(candidate) !== null) {
      prefs.write({ lastDocId: candidate });
      void navigate({ to: "/d/$id", params: { id: candidate }, replace: true });
      return;
    }

    const id = createLocalDocument(environment, sampleContent(uiLanguage));
    void navigate({ to: "/d/$id", params: { id }, replace: true });
  }, [environment, navigate]);

  return (
    <main className="flex flex-1 items-center justify-center bg-[#faf8f5] p-6">
      <p role="status" className="text-sm text-gray-500">
        {t("home.opening")}
      </p>
    </main>
  );
}
