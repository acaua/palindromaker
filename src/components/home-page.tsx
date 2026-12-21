import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";

import { useAppEnvironment } from "@/components/app-environment-context";
import { buttonClass } from "@/components/ui";
import { useI18n } from "@/hooks/use-i18n";
import { recoverySinkFor } from "@/lib/documents";
import { clearShareFragment } from "@/lib/editor-session";
import { captureError } from "@/lib/error-reporting";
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
// A launch is cancelled when the visitor leaves the route: an in-flight step
// never creates or navigates after that, and a failed launch keeps the #t=
// fragment so Retry can try the same text again.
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
  // bumping the attempt re-runs the effect below; Retry is the only writer
  const [attempt, setAttempt] = useState(0);
  // each attempt owns a token; leaving the route (or retrying) invalidates it
  const runRef = useRef(0);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const focusOnRetryRef = useRef(false);

  // Retry replaces the focused button with the loading status; move focus
  // there instead of letting it fall to the body, but never on first mount.
  useEffect(() => {
    if (failed || !focusOnRetryRef.current) return;
    focusOnRetryRef.current = false;
    statusRef.current?.focus();
  }, [failed, attempt]);

  useEffect(() => {
    const run = ++runRef.current;
    const current = (): boolean => runRef.current === run;
    void (async () => {
      const { storage, prefs, documents, backend, windowSession } = environment;
      // A window opened with ?new=1 gets its own blank document instead of
      // resuming the document the other window is editing.
      const freshWindow = new URLSearchParams(window.location.search).get("new") === "1";
      const fail = (error: unknown): void => {
        if (!current()) return;
        captureError(error, "launch");
        setFailed(true);
      };
      try {
        // recover anything a save could not finish before choosing a document;
        // this updates the index too, so a recovered first edit is visible
        await recoverStoredDocuments(
          { storage, backend },
          { onRecovered: recoverySinkFor(documents) },
        );
        if (!current()) return;
        // expired trash is purged on the same load, before a document is chosen
        void trashFor(storage, documents).sweep();

        if (freshWindow) {
          const id = await createLocalDocument(environment, "");
          if (!current()) {
            if (id) {
              void documents.remove(id).catch((error: unknown) => captureError(error, "launch"));
            }
            return;
          }
          if (!id) {
            fail(new Error("Could not create a document"));
            return;
          }
          void navigate({ to: "/d/$id", params: { id }, replace: true, search: {} });
          return;
        }

        const shared = readShareText(window.location.hash);
        if (shared) {
          const from = readFromParam(window.location.search);
          if (from) {
            const text = await documents.readText(from);
            if (!current()) return;
            if (text !== null) {
              prefs.write({ lastDocId: from });
              windowSession.write({ currentDocId: from, pendingDocId: "" });
              clearShareFragment();
              void navigate({ to: "/d/$id", params: { id: from }, replace: true, search: {} });
              return;
            }
          }
          const id = await documents.create({ text: shared, index: true });
          if (!current()) {
            // the visitor left while the document was being written
            if (id) {
              void documents.remove(id).catch((error: unknown) => captureError(error, "launch"));
            }
            return;
          }
          if (!id) {
            fail(new Error("Could not create a document from the share link"));
            return;
          }
          prefs.write({ lastDocId: id, pendingDocId: "" });
          windowSession.write({ currentDocId: id, pendingDocId: "" });
          clearShareFragment();
          void navigate({ to: "/d/$id", params: { id }, replace: true, search: {} });
          return;
        }

        // this window remembers its own document first, so opening the app
        // in a second window does not necessarily jump to the other one
        const own = windowSession.read().currentDocId;
        if (own) {
          const text = await documents.readText(own);
          if (!current()) return;
          if (text !== null) {
            void navigate({ to: "/d/$id", params: { id: own }, replace: true, search: {} });
            return;
          }
          windowSession.write({ currentDocId: "" });
        }

        const last = prefs.read().lastDocId;
        if (last) {
          const text = await documents.readText(last);
          if (!current()) return;
          if (text !== null) {
            windowSession.write({ currentDocId: last });
            void navigate({ to: "/d/$id", params: { id: last }, replace: true, search: {} });
            return;
          }
          // the remembered document is gone; stop pointing at it
          prefs.write({ lastDocId: "" });
        }

        // no pointer: the most recently updated readable document
        const recent = [...documents.index().index.documents].sort(
          (left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt),
        );
        for (const entry of recent) {
          const text = await documents.readText(entry.id);
          if (!current()) return;
          if (text === null) continue;
          prefs.write({ lastDocId: entry.id });
          windowSession.write({ currentDocId: entry.id });
          void navigate({ to: "/d/$id", params: { id: entry.id }, replace: true, search: {} });
          return;
        }

        const id = await createLocalDocument(environment, sampleContent(langRef.current));
        if (!current()) return;
        if (!id) {
          fail(new Error("Could not create a document"));
          return;
        }
        void navigate({ to: "/d/$id", params: { id }, replace: true, search: {} });
      } catch (error) {
        fail(error);
      }
    })();
    return () => {
      // the visitor moved on; invalidate the run so its next await stops
      runRef.current += 1;
    };
  }, [attempt, environment, navigate]);

  const retry = () => {
    focusOnRetryRef.current = true;
    setFailed(false);
    setAttempt((value) => value + 1);
  };

  return (
    <main className="flex flex-1 items-center justify-center bg-paper p-6">
      {failed ? (
        <div className="flex max-w-md flex-col items-center gap-4 text-center">
          <p role="alert" className="text-sm text-gray-600">
            {t("home.failed")}
          </p>
          <button type="button" onClick={retry} className={buttonClass({ size: "lg" })}>
            {t("home.retry")}
          </button>
        </div>
      ) : (
        <p
          ref={statusRef}
          role="status"
          tabIndex={-1}
          className="text-sm text-gray-500 outline-none"
        >
          {t("home.opening")}
        </p>
      )}
    </main>
  );
}
