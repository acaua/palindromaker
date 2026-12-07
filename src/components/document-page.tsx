import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "@tanstack/react-router";

import { useAppEnvironment } from "@/components/app-environment-context";
import Editor from "@/components/editor";
import type { FinderHandle } from "@/components/editor";
import PageHeading from "@/components/page-heading";
import ReaderMain from "@/components/reader-main";
import { useI18n } from "@/hooks/use-i18n";
import { openDocumentSession } from "@/lib/editor-session";
import type { DocumentSession } from "@/lib/editor-session";
import { schema } from "@/lib/editor-schema";
import { sampleContent } from "@/lib/sample";
import { textToDoc } from "@/lib/share-link";

// The route is only a param reader; the view is keyed by id so a same-route
// change (history, the address bar) remounts the session instead of showing
// the previous document.
export default function DocumentPage() {
  const params = useParams({ strict: false }) as { id?: string };
  const id = params.id;
  if (!id) return <DocumentNotFound />;
  return <DocumentView key={id} id={id} />;
}

const DocumentNotFound = () => {
  const { t } = useI18n();
  return (
    <ReaderMain>
      <div className="mx-auto w-full max-w-3xl">
        <PageHeading>{t("editor.notFoundTitle")}</PageHeading>
        <p className="mt-4 text-sm leading-6 text-gray-600 md:text-base md:leading-7">
          {t("editor.notFound")}
        </p>
        <p className="mt-6">
          <Link
            to="/"
            className="rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-violet-700 max-md:inline-flex max-md:min-h-11 max-md:items-center"
          >
            {t("reader.back")}
          </Link>
        </p>
      </div>
    </ReaderMain>
  );
};

function DocumentView({ id }: { id: string }) {
  const { storage, prefs, documents, uiLanguage } = useAppEnvironment();
  const { t } = useI18n();

  const [session] = useState<DocumentSession | null>(() => {
    const resolved = openDocumentSession({ id, storage, schema, prefs });
    if (resolved) return resolved;
    if (storage === null) {
      const preferences = prefs.read();
      return {
        docId: id,
        content: textToDoc(sampleContent(uiLanguage)),
        mirrorEnabled: preferences.mirrorEnabled,
        finderOpen: preferences.finderOpen,
        starred: false,
      };
    }
    return null;
  });

  const [meta, setMeta] = useState(() => documents.meta(id));
  const [title, setTitle] = useState(meta?.title ?? "");
  const [finderOpen, setFinderOpen] = useState(session?.finderOpen ?? true);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    prefs.write({ lastDocId: id });
  }, [id, prefs]);

  const setFinder = useCallback(
    (open: boolean) => {
      setFinderOpen(open);
      prefs.write({ finderOpen: open });
    },
    [prefs],
  );
  const toggleFinder = useCallback(() => setFinder(!finderOpen), [setFinder, finderOpen]);
  const closeFinder = useCallback(() => {
    setFinder(false);
    triggerRef.current?.focus();
  }, [setFinder]);

  useEffect(() => {
    if (!finderOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeFinder();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [finderOpen, closeFinder]);

  // the title placeholder follows the preview once the document is saved
  const refreshMeta = useCallback(() => {
    setMeta(documents.meta(id));
  }, [documents, id]);

  if (!session) return <DocumentNotFound />;

  const finder: FinderHandle = {
    open: finderOpen,
    toggle: toggleFinder,
    close: closeFinder,
    triggerRef,
  };

  const commitTitle = () => {
    if (title.trim() === (meta?.title ?? "")) return;
    const next = documents.rename(id, title);
    // a blocked or failed write must not clear what the user typed
    if (!next) return;
    setMeta(next);
    setTitle(next.title ?? "");
  };

  return (
    <main
      className={`flex flex-1 flex-col bg-[#faf8f5] px-5 py-5 ${
        finderOpen ? "md:pr-[28.75rem] xl:pr-[31.25rem]" : ""
      }`}
    >
      <div className="m-auto w-full max-w-3xl">
        <h1 tabIndex={-1} className="sr-only outline-none">
          Palindromaker
        </h1>
        <p className="mt-2.5 max-w-xl text-sm leading-5 text-gray-600 md:mt-3 md:text-base md:leading-6">
          {t("app.tagline")}
        </p>
        <div className="mt-3">
          <label htmlFor="document-title" className="sr-only">
            {t("editor.titleAria")}
          </label>
          <input
            id="document-title"
            type="text"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            onBlur={commitTitle}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                event.currentTarget.blur();
              }
            }}
            placeholder={meta?.preview || t("editor.untitled")}
            className="w-full rounded-lg border border-transparent bg-transparent px-1 py-1 text-lg font-semibold text-gray-900 placeholder:font-normal placeholder:text-gray-400 hover:border-gray-200 focus:border-violet-300 focus:bg-white focus:outline-none md:text-xl max-md:min-h-11"
          />
        </div>
        <Editor session={session} finder={finder} onDocumentSaved={refreshMeta} />
      </div>
    </main>
  );
}
