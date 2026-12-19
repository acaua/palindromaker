import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearch } from "@tanstack/react-router";

import { useAppEnvironment } from "@/components/app-environment-context";
import DeletedDocument from "@/components/deleted-document";
import Editor from "@/components/editor";
import type { FinderHandle } from "@/components/editor";
import PageHeading from "@/components/page-heading";
import ReaderMain from "@/components/reader-main";
import { buttonClass } from "@/components/ui";
import { useDockedFinder } from "@/hooks/use-docked-finder";
import { useI18n } from "@/hooks/use-i18n";
import { useToday } from "@/hooks/use-today";
import { challengeById, isTodayChallenge } from "@/lib/challenge";
import type { AttachedChallenge } from "@/lib/challenge";
import { readChallengeProgress } from "@/lib/challenge-progress";
import { recoverySinkFor } from "@/lib/documents";
import { openDocumentSession } from "@/lib/editor-session";
import type { DocumentSession } from "@/lib/editor-session";
import { downloadBlob } from "@/lib/download";
import { schema } from "@/lib/editor-schema";
import { setLiveDocumentId } from "@/lib/live-document";
import { dateForKey, dayKey } from "@/lib/local-day";
import { sampleContent } from "@/lib/sample";
import { textToDoc } from "@/lib/share-link";
import { readRawDocument } from "@/lib/stored-document";
import { recoverStoredDocuments } from "@/lib/stored-write";
import { trashFor } from "@/lib/trash";

// The route is only a param reader; the view is keyed by id so a same-route
// change (history, the address bar) remounts the session instead of showing
// the previous document.
export default function DocumentPage() {
  const params = useParams({ strict: false }) as { id?: string };
  const id = params.id;
  if (!id) return <DocumentNotFound />;
  return <DocumentView key={id} id={id} />;
}

const DocumentNotFound = ({ id, raw = null }: { id?: string; raw?: string | null }) => {
  const { t } = useI18n();
  const downloadRaw = () => {
    if (raw === null) return;
    const safeId = (id ?? "document").replace(/[^A-Za-z0-9_-]/g, "_") || "document";
    downloadBlob(new Blob([raw], { type: "application/json" }), `palindromaker-${safeId}-raw.json`);
  };
  return (
    <ReaderMain>
      <div className="mx-auto w-full max-w-3xl xl:max-w-[77rem] xl:px-5">
        <div className="w-full xl:max-w-3xl">
          <PageHeading>{t("editor.notFoundTitle")}</PageHeading>
          <p className="mt-4 text-sm leading-6 text-gray-600 md:text-base md:leading-7">
            {raw !== null ? t("editor.rawAvailable") : t("editor.notFound")}
          </p>
          {raw !== null && (
            <p className="mt-6">
              <button type="button" onClick={downloadRaw} className={buttonClass({ size: "lg" })}>
                {t("editor.rawDownload")}
              </button>
            </p>
          )}
          <p className="mt-6">
            <Link to="/" className={buttonClass({ size: "lg" })}>
              {t("reader.back")}
            </Link>
          </p>
        </div>
      </div>
    </ReaderMain>
  );
};

const DocumentLoading = () => {
  const { t } = useI18n();
  return (
    <main className="flex flex-1 items-center justify-center bg-paper p-6">
      <p role="status" className="text-sm text-gray-500">
        {t("home.opening")}
      </p>
    </main>
  );
};

// The document body is loaded from IndexedDB, so the page resolves the
// session first; the title/finder state mounts only once there is a session.
function DocumentView({ id }: { id: string }) {
  const { storage, prefs, backend, documents } = useAppEnvironment();
  const { lang } = useI18n();
  // The fallback sample is only built when storage is blocked; read the
  // current UI language at that moment without reloading the session when
  // the reader switches language later.
  const langRef = useRef(lang);
  useEffect(() => {
    langRef.current = lang;
  }, [lang]);
  const [session, setSession] = useState<DocumentSession | null | undefined>(undefined);
  const [rawDocument, setRawDocument] = useState<string | null>(null);
  const trash = useMemo(() => trashFor(storage, documents), [storage, documents]);
  const [trashed, setTrashed] = useState(() => trash.has(id) && documents.meta(id) === null);

  // expired trash is purged on the same load that could open a document
  useEffect(() => {
    void trash.sweep();
  }, [trash]);

  useEffect(() => {
    if (trashed) {
      setLiveDocumentId(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        // a journal left by a save that could not finish belongs to the
        // newest reading; recover it (and its index) before reading the doc
        await recoverStoredDocuments(
          { storage, backend },
          { onRecovered: recoverySinkFor(documents) },
        );
        if (cancelled) return;
        const resolved = await openDocumentSession({ id, storage, schema, prefs, backend });
        if (cancelled) return;
        if (resolved) {
          setSession(resolved);
          setLiveDocumentId(id);
          return;
        }
        if (storage === null) {
          // storage is blocked: the editor still works, in memory, from the sample
          const preferences = prefs.read();
          const sample = sampleContent(langRef.current);
          setSession({
            docId: id,
            content: textToDoc(sample),
            text: sample,
            revision: "",
            mirrorEnabled: preferences.mirrorEnabled,
            finderOpen: preferences.finderOpen,
            starred: false,
            indexed: false,
          });
          setLiveDocumentId(id);
          return;
        }
        // the record may still be in the backend even when it cannot be read
        // as an editable document; keep it downloadable, never writable here
        const raw = await readRawDocument(backend, id).catch(() => null);
        if (cancelled) return;
        setRawDocument(raw);
        setLiveDocumentId(null);
        setSession(null);
      } catch {
        // an unexpected read failure still leaves raw bytes to download
        const raw = await readRawDocument(backend, id).catch(() => null);
        if (cancelled) return;
        setRawDocument(raw);
        setLiveDocumentId(null);
        setSession(null);
      }
    })();
    return () => {
      cancelled = true;
      setLiveDocumentId(null);
    };
  }, [id, storage, backend, prefs, documents, trashed]);

  if (trashed) {
    return (
      <ReaderMain>
        <DeletedDocument id={id} onRestored={() => setTrashed(false)} />
      </ReaderMain>
    );
  }
  if (session === undefined) return <DocumentLoading />;
  if (session === null) return <DocumentNotFound id={id} raw={rawDocument} />;
  return <DocumentEditor key={id} id={id} session={session} />;
}

const TITLE_SAVE_DELAY = 400;

function DocumentEditor({ id, session }: { id: string; session: DocumentSession }) {
  const { prefs, documents, storage } = useAppEnvironment();
  const { t } = useI18n();
  const { challenge: challengeId } = useSearch({ from: "/d/$id" });
  const today = dayKey(useToday());
  const challenge = useMemo<AttachedChallenge | null>(() => {
    const located = challengeById(challengeId);
    if (!located) return null;
    const progress = readChallengeProgress(storage, today);
    const counts =
      isTodayChallenge(located, dateForKey(today)) &&
      (!progress.completedToday || progress.completedChallengeId === located.challenge.id);
    return {
      challenge: located.challenge,
      counts,
      today,
    };
  }, [challengeId, storage, today]);

  const [meta, setMeta] = useState(() => documents.meta(id));
  const [title, setTitle] = useState(meta?.title ?? "");
  // The title autosaves like the body: the refs make the latest typed value
  // available to the debounce timer and to the pagehide/unmount flush, where
  // waiting for a React render would be too late.
  const titleRef = useRef(meta?.title ?? "");
  const savedTitleRef = useRef(meta?.title ?? "");
  const titleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showTagline = !meta?.title?.trim();
  const [finderOpen, setFinderOpen] = useState(session.finderOpen);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const docked = useDockedFinder();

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
    // At xl the finder is a permanent sidebar; Escape has nothing to close.
    if (!finderOpen || docked) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeFinder();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [finderOpen, docked, closeFinder]);

  const finder: FinderHandle = {
    open: finderOpen,
    toggle: toggleFinder,
    close: closeFinder,
    triggerRef,
  };

  const clearTitleTimer = useCallback(() => {
    if (titleTimerRef.current) clearTimeout(titleTimerRef.current);
    titleTimerRef.current = null;
  }, []);

  // Persist whatever is currently typed. `normalize` trims the input on a
  // successful blur/Enter commit; the background save leaves the caret alone.
  // `updateUi` is false for the final unmount flush, where setting React
  // state serves no purpose.
  const flushTitle = useCallback(
    (normalize: boolean, updateUi = true): boolean => {
      clearTitleTimer();
      const value = titleRef.current;
      const trimmed = value.trim();
      if (trimmed === savedTitleRef.current) {
        if (updateUi && normalize) setTitle(savedTitleRef.current);
        return true;
      }
      const next = documents.rename(id, value, session.text);
      // a blocked or failed write must not clear what the user typed
      if (!next) return false;
      savedTitleRef.current = next.title ?? "";
      if (updateUi) {
        setMeta(next);
        if (normalize) setTitle(next.title ?? "");
      }
      return true;
    },
    [clearTitleTimer, documents, id, session.text],
  );

  // Flush an unsaved title when the tab hides or closes; a synchronous
  // localStorage write is reliable here, unlike waiting for a debounce.
  useEffect(() => {
    const onPageHide = () => {
      void flushTitle(false, false);
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") void flushTitle(false);
    };
    window.addEventListener("pagehide", onPageHide);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("visibilitychange", onVisibility);
      void flushTitle(false, false);
    };
  }, [flushTitle]);

  const changeTitle = (value: string) => {
    titleRef.current = value;
    setTitle(value);
    clearTitleTimer();
    if (value.trim() === savedTitleRef.current) return;
    titleTimerRef.current = setTimeout(() => {
      titleTimerRef.current = null;
      void flushTitle(false);
    }, TITLE_SAVE_DELAY);
  };

  return (
    <main className="flex flex-1 flex-col bg-paper px-5 py-5">
      <div className="mx-auto w-full max-w-3xl xl:max-w-[77rem] xl:px-5">
        <div className="w-full xl:max-w-3xl">
          <h1 tabIndex={-1} className="sr-only outline-none">
            Palindromaker
          </h1>
          {showTagline && (
            <p className="mt-2.5 max-w-xl text-sm leading-5 text-gray-600 md:mt-3 md:text-base md:leading-6">
              {t("app.tagline")}
            </p>
          )}
          <div className={showTagline ? "mt-3" : "mt-1"}>
            <label htmlFor="document-title" className="sr-only">
              {t("editor.titleAria")}
            </label>
            <input
              id="document-title"
              type="text"
              value={title}
              onChange={(event) => changeTitle(event.target.value)}
              onBlur={() => void flushTitle(true)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  event.currentTarget.blur();
                }
              }}
              placeholder={t("editor.titlePlaceholder")}
              className="w-full rounded-lg border border-transparent bg-transparent px-1 py-1 text-lg font-semibold text-gray-900 outline-none transition placeholder:font-normal placeholder:text-gray-400 hover:border-gray-200 focus:border-violet-400 focus:bg-white focus:ring-2 focus:ring-violet-500 md:text-xl max-md:min-h-11"
            />
          </div>
          <Editor session={session} finder={finder} challenge={challenge} />
        </div>
      </div>
    </main>
  );
}
