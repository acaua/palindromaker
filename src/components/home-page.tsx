import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";

import { useAppEnvironment } from "@/components/app-environment-context";
import { buttonClass } from "@/components/ui";
import { useI18n } from "@/hooks/use-i18n";
import { recoverySinkFor } from "@/lib/documents";
import { clearShareFragment } from "@/lib/editor-session";
import { captureError } from "@/lib/error-reporting";
import { startNewDocument } from "@/lib/open-document";
import { readShareText } from "@/lib/share-link";
import { readFromParam } from "@/lib/source-doc";
import { recoverStoredDocuments } from "@/lib/stored-write";
import { trashFor } from "@/lib/trash";

// The home route starts a new palindrome: it creates a fresh document and
// hands off to /d/:id, where the editor actually mounts. Each browser tab
// keeps its own document in its own URL, so opening a new tab never shares or
// resumes another tab's reading. A shared #t= fragment becomes a new document
// (or returns to `from`'s document when the reader came from the library).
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
      const { storage, prefs, documents, backend, windowSession, presence } = environment;
      const fail = (error: unknown): void => {
        if (!current()) return;
        captureError(error, "launch");
        setFailed(true);
      };
      try {
        // recover anything a save could not finish before choosing a document;
        // this updates the index too, so a recovered first edit is visible.
        // A document being edited in another live tab is left alone.
        await recoverStoredDocuments(
          { storage, backend },
          {
            onRecovered: recoverySinkFor(documents),
            isLiveElsewhere: (id) => presence.isLiveElsewhere(id),
          },
        );
        if (!current()) return;
        // expired trash is purged on the same load, before a document is chosen
        void trashFor(storage, documents).sweep();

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

        // "/" always starts a new palindrome — a fresh pending document (the
        // localized sample is seeded only while the library is empty)
        const id = await startNewDocument(environment, langRef.current);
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
