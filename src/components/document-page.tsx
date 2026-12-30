import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";

import { useAppEnvironment } from "@/components/app-environment-context";
import BlankPage from "@/components/blank-page";
import DeletedDocument from "@/components/deleted-document";
import type { FinderHandle } from "@/components/editor";
import OpenElsewhere from "@/components/open-elsewhere";
import PageHeading from "@/components/page-heading";
import ReaderMain from "@/components/reader-main";
import { buttonClass, cardClass } from "@/components/ui";
import { useDockedFinder } from "@/hooks/use-docked-finder";
import { useI18n } from "@/hooks/use-i18n";
import { useToday } from "@/hooks/use-today";
import { challengeById, isTodayChallenge } from "@/lib/challenge";
import type { AttachedChallenge } from "@/lib/challenge";
import { recordChallengeAttempt } from "@/lib/challenge-attempt";
import { readChallengeProgress } from "@/lib/challenge-progress";
import { previewOf, recoverySinkFor } from "@/lib/documents";
import { openDocumentSession } from "@/lib/editor-session";
import type { SessionSeed } from "@/lib/editor-session";
import { downloadBlob } from "@/lib/download";
import { markForkNotice } from "@/lib/fork-notice";
import { setLiveDocumentId } from "@/lib/live-document";
import { dateForKey, dayKey } from "@/lib/local-day";
import { createCopyOfDocument } from "@/lib/open-document";
import { textToDoc } from "@/lib/share-link";
import { readRawDocument } from "@/lib/stored-document";
import { recoverStoredDocuments } from "@/lib/stored-write";
import { trashFor } from "@/lib/trash";

// The route is only a param reader; the view is keyed by id so a same-route
// change (history, the address bar) remounts the session instead of showing
// the previous one.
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
          <p className="mt-4 text-sm leading-6 text-muted md:text-base md:leading-7">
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

// Editor (and with it TipTap/ProseMirror) loads as its own chunk; the page
// shell and tagline can paint while the heavy editor chunk is still arriving.
const loadEditor = () => import("@/components/editor");
const Editor = lazy(loadEditor);
// the React.lazy import keeps the real error path; the early warm-up only
// ignores its own rejection so a flaky chunk cannot escape as an unhandled one
const prefetchEditor = (): void => {
  void loadEditor().catch(() => undefined);
};

// The page around the editor. The column leaves room for the rail only while the
// finder is beside it, so closing the finder gives the text the whole width.
const EditorMain = ({ rail, children }: { rail: boolean; children: ReactNode }) => (
  <main className="flex flex-1 flex-col bg-page px-5 pt-5 pb-5">
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col xl:max-w-[77rem] xl:px-5">
      <div className={`flex w-full flex-1 flex-col ${rail ? "xl:max-w-3xl" : ""}`}>
        <h1 tabIndex={-1} className="sr-only outline-none">
          Palindromaker
        </h1>
        {children}
      </div>
    </div>
  </main>
);

// The editor's footprint while its chunk loads. A document the library does not
// know is a blank one, whose page can already be read.
const EditorSkeleton = ({ blank, challenge }: { blank: boolean; challenge: boolean }) => {
  const { t } = useI18n();
  return (
    <>
      <div className="flex min-h-[3.25rem] items-center">
        {!blank && (
          <div aria-hidden="true" className="h-6 w-40 rounded bg-line motion-safe:animate-pulse" />
        )}
      </div>
      <div className={`grid min-h-[14.375rem] flex-1 md:min-h-[18.75rem] ${cardClass}`}>
        {blank ? (
          <BlankPage example={!challenge} />
        ) : (
          <div aria-hidden="true" className="px-5 pt-8 md:px-9 md:pt-11">
            <div className="h-6 w-2/3 rounded bg-line motion-safe:animate-pulse" />
          </div>
        )}
      </div>
      {/* the footer's height, so the sheet keeps its own when it arrives */}
      <div aria-hidden="true" className="h-[6.375rem] md:h-[3.375rem]" />
      <p role="status" className="sr-only">
        {t("home.opening")}
      </p>
    </>
  );
};

type DocumentViewState =
  | { status: "loading" }
  | { status: "editing"; seed: SessionSeed; claimed: boolean }
  | { status: "elsewhere"; seed: SessionSeed; free: boolean }
  | { status: "not-found"; raw: string | null };

// The document body is loaded from IndexedDB, so the page resolves the
// session first; the title/finder state mounts only once there is a session.
function DocumentView({ id }: { id: string }) {
  const environment = useAppEnvironment();
  const { storage, prefs, backend, documents, presence } = environment;
  const navigate = useNavigate();
  const { challenge: challengeId } = useSearch({ from: "/d/$id" });
  const today = dayKey(useToday());
  const [state, setState] = useState<DocumentViewState>({ status: "loading" });
  const [copyBusy, setCopyBusy] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const releaseRef = useRef<(() => void) | null>(null);
  // true between pagehide and pageshow: the page has let its claim go (for
  // bfcache or unload) and must not take a claim while it is gone
  const leftRef = useRef(false);
  // One live claim at a time: a late duplicate (a concurrent pageshow and
  // focus retry) releases its extra handle instead of overwriting the first.
  const takeClaim = useCallback((release: () => void): boolean => {
    if (releaseRef.current) {
      release();
      return false;
    }
    releaseRef.current = release;
    return true;
  }, []);
  const trash = useMemo(() => trashFor(storage, documents), [storage, documents]);
  const [trashed, setTrashed] = useState(() => trash.has(id) && documents.meta(id) === null);

  // expired trash is purged on the same load that could open a document
  useEffect(() => {
    void trash.sweep();
  }, [trash]);

  useEffect(() => {
    if (trashed) return;
    let cancelled = false;
    let release: (() => void) | null = null;
    void (async () => {
      // start both heavy pieces while the local document resolves: the
      // editor chunk and the schema both pull TipTap, and neither should
      // delay the tagline/shell paint
      prefetchEditor();
      const schemaPromise = import("@/lib/editor-schema").then((module) => module.schema);
      const finishNotFound = async () => {
        const raw = await readRawDocument(backend, id).catch(() => null);
        if (cancelled) return;
        // a dead or unreadable URL must not stay claimed while it is shown
        release?.();
        release = null;
        releaseRef.current?.();
        releaseRef.current = null;
        setState({ status: "not-found", raw });
      };
      try {
        // Presence first: a live claim means this tab owns the document, so
        // its own journal may be recovered and other live tabs' journals are
        // left alone. Without a claim another tab is editing it: read the
        // stored copy and offer a choice instead of opening the editor.
        const claim = await presence.claim(id);
        if (cancelled) {
          claim?.();
          return;
        }
        if (claim === null) {
          const schema = await schemaPromise;
          if (cancelled) return;
          const resolved = await openDocumentSession({ id, storage, schema, prefs, backend });
          if (cancelled) return;
          if (resolved) {
            setState({ status: "elsewhere", seed: resolved, free: false });
            return;
          }
          await finishNotFound();
          return;
        }
        release = claim;
        releaseRef.current = claim;
        // a journal left by a save that could not finish belongs to the
        // newest reading; recover it (and its index) before reading the doc
        await recoverStoredDocuments(
          { storage, backend },
          {
            onRecovered: recoverySinkFor(documents),
            isLiveElsewhere: (docId) => presence.isLiveElsewhere(docId),
          },
        );
        if (cancelled) return;
        const schema = await schemaPromise;
        if (cancelled) return;
        const resolved = await openDocumentSession({ id, storage, schema, prefs, backend });
        if (cancelled) return;
        if (resolved) {
          setState({ status: "editing", seed: resolved, claimed: true });
          return;
        }
        if (storage === null) {
          // storage is blocked: the editor still works, in memory, from a blank page
          const preferences = prefs.read();
          setState({
            status: "editing",
            claimed: true,
            seed: {
              docId: id,
              content: textToDoc(""),
              text: "",
              revision: "",
              mirrorEnabled: preferences.mirrorEnabled,
              finderOpen: preferences.finderOpen,
              starred: false,
              indexed: false,
            },
          });
          return;
        }
        // the record may still be in the backend even when it cannot be read
        // as an editable document; keep it downloadable, never writable here
        await finishNotFound();
      } catch {
        // an unexpected read failure still leaves raw bytes to download
        await finishNotFound();
      }
    })();
    return () => {
      cancelled = true;
      release?.();
      // a claim taken later (a pageshow re-claim, Edit here anyway, or Open in
      // this tab) is released here too when the view goes away
      releaseRef.current?.();
      releaseRef.current = null;
    };
  }, [id, storage, backend, prefs, documents, presence, trashed]);

  const editing = state.status === "editing" && !trashed;

  // Leaving the page (including a trip into the back/forward cache) releases
  // the claim so a frozen page cannot keep another tab blocked; coming back
  // from bfcache claims it again when it is free, otherwise editing goes on
  // without a claim and the fork is the safety net.
  useEffect(() => {
    if (!editing) return undefined;
    if (typeof window === "undefined") return undefined;
    let active = true;
    const onPageHide = () => {
      leftRef.current = true;
      releaseRef.current?.();
      releaseRef.current = null;
      // the tab no longer holds the claim; if it comes back from bfcache
      // while another tab owns the document, the focus retry can claim it
      setState((current) =>
        current.status === "editing" && current.claimed ? { ...current, claimed: false } : current,
      );
    };
    const onPageShow = (event: PageTransitionEvent) => {
      leftRef.current = false;
      if (!event.persisted) return;
      void presence.claim(id).then((release) => {
        if (!release) return;
        if (!active || leftRef.current) {
          release();
          return;
        }
        if (!takeClaim(release)) return;
        setState((current) =>
          current.status === "editing" && !current.claimed
            ? { ...current, claimed: true }
            : current,
        );
      });
    };
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      active = false;
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [editing, id, presence, takeClaim]);

  useEffect(() => {
    if (!editing) {
      setLiveDocumentId(null);
      return undefined;
    }
    setLiveDocumentId(id);
    return () => setLiveDocumentId(null);
  }, [editing, id]);

  // While the card is up, the other tab may close: re-check on focus and offer
  // to open the document here once it is free.
  const elsewhere = state.status === "elsewhere";
  const elsewhereFree = state.status === "elsewhere" ? state.free : false;

  useEffect(() => {
    if (!elsewhere || elsewhereFree) return undefined;
    if (typeof window === "undefined") return undefined;
    const check = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      void presence.isLiveElsewhere(id).then((live) => {
        if (live) return;
        setState((current) =>
          current.status === "elsewhere" && !current.free ? { ...current, free: true } : current,
        );
      });
    };
    window.addEventListener("focus", check);
    return () => window.removeEventListener("focus", check);
  }, [elsewhere, elsewhereFree, id, presence]);

  // "Edit here anyway" edits without a claim; if the owning tab lets go, this
  // tab quietly claims the document on focus so a third tab sees it live.
  const retryingClaim = state.status === "editing" && !state.claimed && !trashed;

  useEffect(() => {
    if (!retryingClaim) return undefined;
    if (typeof window === "undefined") return undefined;
    let active = true;
    const tryClaim = () => {
      if (leftRef.current) return;
      void presence.claim(id).then((release) => {
        if (!release) return;
        if (!active || leftRef.current) {
          release();
          return;
        }
        if (!takeClaim(release)) return;
        setState((current) =>
          current.status === "editing" && !current.claimed
            ? { ...current, claimed: true }
            : current,
        );
      });
    };
    window.addEventListener("focus", tryClaim);
    return () => {
      active = false;
      window.removeEventListener("focus", tryClaim);
    };
  }, [retryingClaim, id, presence, takeClaim]);

  const openHere = async () => {
    if (state.status !== "elsewhere") return;
    const seed = state.seed;
    const release = await presence.claim(id);
    if (release === null) {
      setState((current) =>
        current.status === "elsewhere" ? { ...current, free: false } : current,
      );
      return;
    }
    // a double click can claim twice; keep only the first handle
    if (!takeClaim(release)) return;
    setState({ status: "editing", seed, claimed: true });
  };

  const openCopy = async () => {
    if (state.status !== "elsewhere" || copyBusy) return;
    setCopyBusy(true);
    setCopyFailed(false);
    try {
      const schema = await import("@/lib/editor-schema").then((module) => module.schema);
      // read the latest stored record: the other tab may have saved since
      const fresh = await openDocumentSession({ id, storage, schema, prefs, backend });
      if (!fresh) {
        setCopyFailed(true);
        setCopyBusy(false);
        return;
      }
      const newId = await createCopyOfDocument(environment, {
        id,
        text: fresh.text,
        content: fresh.content,
      });
      if (!newId) {
        setCopyFailed(true);
        setCopyBusy(false);
        return;
      }
      if (challengeId && storage) {
        recordChallengeAttempt(storage, { day: today, challengeId, docId: newId });
      }
      void navigate({
        to: "/d/$id",
        params: { id: newId },
        search: (previous) => previous,
        replace: true,
      });
    } catch {
      setCopyFailed(true);
      setCopyBusy(false);
    }
  };

  const editHere = () => {
    setState((current) =>
      current.status === "elsewhere"
        ? { status: "editing", seed: current.seed, claimed: false }
        : current,
    );
  };

  if (trashed) {
    return (
      <ReaderMain>
        <DeletedDocument id={id} onRestored={() => setTrashed(false)} />
      </ReaderMain>
    );
  }
  if (state.status === "loading") {
    return (
      <EditorMain rail={prefs.read().dockedFinderOpen}>
        <EditorSkeleton blank={documents.meta(id) === null} challenge={challengeId !== undefined} />
      </EditorMain>
    );
  }
  if (state.status === "not-found") return <DocumentNotFound id={id} raw={state.raw} />;
  if (state.status === "elsewhere") {
    const label = documents.meta(id)?.title ?? previewOf(state.seed.text);
    return (
      <main className="flex flex-1 flex-col bg-page px-5 py-5">
        <div className="mx-auto w-full max-w-3xl xl:max-w-[77rem] xl:px-5">
          <div className="w-full xl:max-w-3xl">
            <OpenElsewhere
              label={label}
              free={state.free}
              copyBusy={copyBusy}
              failed={copyFailed}
              onOpenHere={() => void openHere()}
              onOpenCopy={() => void openCopy()}
              onEditHere={editHere}
            />
          </div>
        </div>
      </main>
    );
  }
  return <DocumentEditor key={id} id={id} session={state.seed} />;
}

function DocumentEditor({ id, session }: { id: string; session: SessionSeed }) {
  const { prefs, storage, windowSession } = useAppEnvironment();
  const { challenge: challengeId } = useSearch({ from: "/d/$id" });
  const today = dayKey(useToday());
  const navigate = useNavigate();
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

  // two layouts, two remembered choices: beside the sheet the finder starts
  // open, below it it starts closed
  const [panelOpen, setPanelOpen] = useState(session.finderOpen);
  const [railOpen, setRailOpen] = useState(() => prefs.read().dockedFinderOpen);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const docked = useDockedFinder();
  const finderOpen = docked ? railOpen : panelOpen;

  useEffect(() => {
    windowSession.write({ currentDocId: id });
    prefs.write({ lastDocId: id });
    // a document already in the library is not pending anymore
    if (session.indexed) {
      if (windowSession.read().pendingDocId === id) windowSession.write({ pendingDocId: "" });
      if (prefs.read().pendingDocId === id) prefs.write({ pendingDocId: "" });
    }
  }, [id, prefs, session.indexed, windowSession]);

  // A save lost the revision race: this tab's text was written as a
  // new copy. Move the tab there, carrying the window pointers, the challenge
  // attempt and the one-time notice; the route's search stays.
  const onForked = useCallback(
    (newId: string) => {
      if (windowSession.read().pendingDocId === id) windowSession.write({ pendingDocId: "" });
      windowSession.write({ currentDocId: newId });
      if (prefs.read().pendingDocId === id) prefs.write({ pendingDocId: "" });
      prefs.write({ lastDocId: newId });
      if (challenge) {
        recordChallengeAttempt(storage, {
          day: challenge.today,
          challengeId: challenge.challenge.id,
          docId: newId,
        });
      }
      markForkNotice(newId);
      void navigate({
        to: "/d/$id",
        params: { id: newId },
        search: (previous) => previous,
        replace: true,
      });
    },
    [challenge, id, navigate, prefs, storage, windowSession],
  );

  // the blank document stays pending and unindexed; the next new one cleans it
  // up, so Back must not lead to it
  const onContinue = useCallback(
    (lastId: string) => {
      void navigate({ to: "/d/$id", params: { id: lastId }, search: {}, replace: true });
    },
    [navigate],
  );

  const setFinder = useCallback(
    (open: boolean) => {
      if (docked) setRailOpen(open);
      else setPanelOpen(open);
      prefs.write(docked ? { dockedFinderOpen: open } : { finderOpen: open });
    },
    [docked, prefs],
  );
  const showFinder = useCallback(() => setFinder(true), [setFinder]);
  // the control that closed it vanished, and Find words only comes back with
  // the next render, so the focus moves there afterwards
  const returnFocusRef = useRef(false);
  const closeFinder = useCallback(() => {
    returnFocusRef.current = true;
    setFinder(false);
  }, [setFinder]);
  useEffect(() => {
    if (finderOpen || !returnFocusRef.current) return;
    returnFocusRef.current = false;
    triggerRef.current?.focus();
  }, [finderOpen]);

  useEffect(() => {
    // Beside the sheet the finder covers nothing, so Escape leaves it alone.
    if (!finderOpen || docked) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeFinder();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [finderOpen, docked, closeFinder]);

  const finder: FinderHandle = {
    open: finderOpen,
    show: showFinder,
    close: closeFinder,
    triggerRef,
  };

  return (
    <EditorMain rail={railOpen}>
      <Suspense
        fallback={<EditorSkeleton blank={session.text === ""} challenge={challenge !== null} />}
      >
        <Editor
          session={session}
          finder={finder}
          challenge={challenge}
          onForked={onForked}
          onContinue={onContinue}
        />
      </Suspense>
    </EditorMain>
  );
}
