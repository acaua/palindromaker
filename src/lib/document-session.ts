import type { JSONContent } from "@tiptap/core";
import type { Schema } from "@tiptap/pm/model";

import type { ContentBackend } from "@/lib/content-backend";
import type { DocumentsStore } from "@/lib/documents";
import { copyTitleOf } from "@/lib/documents";
import { getUiLanguage, translate } from "@/lib/i18n";
import { localId } from "@/lib/local-id";
import { textToDoc } from "@/lib/share-link";
import type { StorageLike } from "@/lib/storage";
import { writeStoredDocument } from "@/lib/stored-write";
import type { Presence } from "@/lib/tab-presence";
import { mostlyReplaced, shouldCaptureVersion, VERSION_IDLE_MS } from "@/lib/version-policy";
import { MAX_VERSION_TEXT, appendOutcome } from "@/lib/versions";
import type { AppendOutcome, VersionKind, VersionsStore } from "@/lib/versions";

// One open document's session: the rules that keep a reading durable while it
// is being edited. It owns the debounced body and title saves, the
// favorite mark, version capture and snapshot-before-replace — behind one
// small interface, free of React and TipTap. The editor binds a
// DocumentAdapter and the React hook.
//
// A session is a strict single writer: it never adopts another tab's text,
// and it only ever advances its own revision. When its save loses the
// revision compare-and-write, another tab advanced the record first; this
// tab forks its text into a brand-new copy and reports the new id
// through onForked, so the caller can move the tab there. Nothing is frozen
// and nothing overwrites the other tab's reading.
//
// It stops at the stored-write seam: the record write, the index, and the
// timeline store are dependencies, not part of this module.

export const BODY_SAVE_DELAY = 500;
export const TITLE_SAVE_DELAY = 400;

export interface DocumentAdapter {
  getText: () => string;
  getJSON: () => JSONContent;
  setContent: (content: JSONContent, options?: { emitUpdate?: boolean }) => unknown;
  on: (event: "update" | "destroy", handler: () => void) => unknown;
  off: (event: "update" | "destroy", handler: () => void) => unknown;
}

// The environment's clocks and listeners, injected so the session rules run
// under node tests with fake timers and an explicit lifecycle.
export interface SessionScheduler {
  setTimeout: (handler: () => void, ms: number) => unknown;
  clearTimeout: (handle: unknown) => void;
}

export interface SessionLifecycle {
  onBeforeUnload: (handler: () => void) => () => void;
  onPageHide: (handler: () => void) => () => void;
  onHidden: (handler: () => void) => () => void;
}

const defaultScheduler: SessionScheduler = {
  setTimeout: (handler, ms) => setTimeout(handler, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

const onWindow = (event: string, handler: EventListener): (() => void) => {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(event, handler);
  return () => window.removeEventListener(event, handler);
};

export const browserSessionLifecycle = (): SessionLifecycle => ({
  onBeforeUnload: (handler) => onWindow("beforeunload", handler),
  onPageHide: (handler) => onWindow("pagehide", handler),
  onHidden: (handler) => {
    if (typeof document === "undefined") return () => {};
    const listener = () => {
      if (document.visibilityState === "hidden") handler();
    };
    document.addEventListener("visibilitychange", listener);
    return () => document.removeEventListener("visibilitychange", listener);
  },
});

export type CaptureOutcome = AppendOutcome;

export type ReplaceOutcome = "replaced" | "failed" | "too_long";

export interface TitleSaveResult {
  ok: boolean;
  // the title the store now holds (unchanged when the write failed)
  title: string;
}

export interface DocumentSessionSnapshot {
  starred: boolean;
  versionRevision: number;
  savedTitle: string;
}

export interface SessionCallbacks {
  onSaved?: () => void;
  onSaveError?: () => void;
  onCaptured?: (kind: VersionKind) => void;
  onFailed?: () => void;
  // a save lost the revision race and this tab's text was written as a new
  // copy with this id; the caller moves the tab there
  onForked?: (newDocId: string) => void;
}

export interface DocumentSessionOptions extends SessionCallbacks {
  docId: string;
  // the record revision the first save compares against
  revision: string | null;
  storage: StorageLike | null;
  backend: ContentBackend;
  schema: Schema;
  documents: DocumentsStore;
  versions: VersionsStore;
  document: DocumentAdapter;
  // true when the document was already in the library at mount; a pending
  // document is not captured as a baseline version
  baseline: boolean;
  initialTitle: string;
  // the seed reading, used when a pending document's title indexes it before
  // the first body save
  fallbackText: string;
  starred: boolean;
  // claim a fresh copy's id while it is being written; advisory, optional
  presence?: Presence;
  // the "(copy)" suffix for a forked title, in the current UI language
  copySuffix?: () => string;
  scheduler?: SessionScheduler;
  lifecycle?: SessionLifecycle;
}

export interface DocumentSession {
  getSnapshot: () => DocumentSessionSnapshot;
  subscribe: (listener: () => void) => () => void;
  // replaces the callbacks without recreating the session, so the React
  // binding never depends on callback identity
  setCallbacks: (callbacks: SessionCallbacks) => void;
  // attaches listeners and captures the library baseline; the hook calls it
  // from its effect, so constructing the session stays side-effect free
  start: () => void;
  detach: () => void;
  // the raw text as the editor now reads it; drives version capture
  noteText: (raw: string) => void;
  setTitle: (value: string) => void;
  flushTitle: () => TitleSaveResult;
  // the favorite mark; false when it could not be written
  setFavorite: (next: boolean) => Promise<boolean>;
  captureNow: (kind: VersionKind) => Promise<CaptureOutcome>;
  // the save shortcut: write the text now and keep it as a pinned version
  saveNow: () => Promise<CaptureOutcome>;
  replaceReading: (reading: { text: string; content?: JSONContent }) => Promise<ReplaceOutcome>;
}

export const createDocumentSession = (options: DocumentSessionOptions): DocumentSession => {
  const {
    docId,
    revision,
    storage,
    backend,
    documents,
    versions,
    document: adapter,
    baseline,
    initialTitle,
    fallbackText,
    scheduler = defaultScheduler,
    lifecycle = browserSessionLifecycle(),
  } = options;

  let callbacks: SessionCallbacks = {
    onSaved: options.onSaved,
    onSaveError: options.onSaveError,
    onCaptured: options.onCaptured,
    onFailed: options.onFailed,
    onForked: options.onForked,
  };
  const setCallbacks = (next: SessionCallbacks) => {
    callbacks = next;
  };

  let syncedWith = revision;
  let inFlight = false;
  let queued = false;
  // Set once a lost race sends this session to a new copy: no further save,
  // title or version write belongs to the old record.
  let moved = false;
  // A failed fork leaves the text only on screen; hiding or leaving the page
  // retries the fork even when no further edit scheduled a save.
  let needsFork = false;
  // While a fork is pending, nothing but the body save (which retries it) may
  // write to the old record: no title, version, star or restore.
  const leaving = () => moved || needsFork;

  let starred = options.starred;
  let versionRevision = 0;
  let savedTitle = initialTitle;
  let titleDraft = initialTitle;
  let titleTimer: unknown;
  let bodyTimer: unknown;
  let versionTimer: unknown;

  let latestText = adapter.getText();
  let previousText: string | null = latestText;
  let dirty = false;
  let baselineDone = false;

  const listeners = new Set<() => void>();
  let snapshot: DocumentSessionSnapshot = {
    starred,
    versionRevision,
    savedTitle,
  };

  const emit = () => {
    snapshot = { starred, versionRevision, savedTitle };
    for (const listener of Array.from(listeners)) listener();
  };

  // --- body -----------------------------------------------------------------

  const fork = async (): Promise<void> => {
    if (moved) return;
    moved = true;
    needsFork = true;
    queued = false;
    if (bodyTimer !== undefined) {
      scheduler.clearTimeout(bodyTimer);
      bodyTimer = undefined;
    }
    if (titleTimer !== undefined) {
      scheduler.clearTimeout(titleTimer);
      titleTimer = undefined;
    }
    if (versionTimer !== undefined) {
      scheduler.clearTimeout(versionTimer);
      versionTimer = undefined;
    }
    try {
      const newId = localId();
      // claim the fresh id so a recovery sweep in another tab leaves the
      // copy's journal alone while it is being written
      const release = (await options.presence?.claim(newId)) ?? (() => {});
      try {
        let text = adapter.getText();
        const created = await documents.createCopy({
          id: newId,
          text,
          doc: adapter.getJSON(),
          title: copyTitleOf(
            titleDraft,
            options.copySuffix?.() ?? translate(getUiLanguage(), "copy.suffix"),
          ),
        });
        if (created === null) throw new Error("Could not keep a copy");
        let revision = created.revision;
        // typing while the copy was being written: bring the copy up to date
        // before navigating, since the next editor reads it from storage
        for (let attempt = 0; attempt < 5; attempt += 1) {
          const latest = adapter.getText();
          if (latest === text) break;
          text = latest;
          if (!storage) break;
          const result = await writeStoredDocument(
            { storage, backend },
            { id: newId, text, doc: adapter.getJSON(), base: revision },
          );
          if (result.status !== "written") break;
          revision = result.stored.revision;
          documents.recordReading(newId, text);
        }
      } finally {
        release();
      }
      needsFork = false;
      callbacks.onForked?.(newId);
    } catch {
      // the text is still on screen; the next save — or hiding/leaving the
      // page — retries the fork
      moved = false;
      callbacks.onSaveError?.();
    }
  };

  const save = () => {
    if (!storage || moved) return;
    if (inFlight) {
      // the latest text will be saved when the current write lands
      queued = true;
      return;
    }
    inFlight = true;
    void writeStoredDocument(
      { storage, backend },
      { id: docId, text: adapter.getText(), doc: adapter.getJSON(), base: syncedWith },
    )
      .then((result) => {
        inFlight = false;
        if (moved) return;
        if (result.status === "conflict") {
          queued = false;
          void fork();
          return;
        }
        if (result.status !== "written") {
          callbacks.onSaveError?.();
          queued = false;
          return;
        }
        syncedWith = result.stored.revision;
        // the index meta follows the reading that actually landed
        if (documents.recordReading(docId, result.stored.text)) callbacks.onSaved?.();
        else callbacks.onSaveError?.();
        if (queued) {
          queued = false;
          save();
        }
      })
      .catch(() => {
        inFlight = false;
        queued = false;
        callbacks.onSaveError?.();
      });
  };

  const flushBody = () => {
    if (bodyTimer !== undefined) {
      scheduler.clearTimeout(bodyTimer);
      bodyTimer = undefined;
      save();
      return;
    }
    // a fork that could not write its copy has no timer left: retry it when
    // the page hides or unloads so the text is not lost on close
    if (needsFork && !inFlight && !moved) save();
  };

  const scheduleSave = () => {
    if (!storage || moved) return;
    if (bodyTimer !== undefined) scheduler.clearTimeout(bodyTimer);
    bodyTimer = scheduler.setTimeout(() => {
      bodyTimer = undefined;
      save();
    }, BODY_SAVE_DELAY);
  };

  // --- title ---------------------------------------------------------------

  const clearTitleTimer = () => {
    if (titleTimer === undefined) return;
    scheduler.clearTimeout(titleTimer);
    titleTimer = undefined;
  };

  const flushTitle = (): TitleSaveResult => {
    clearTitleTimer();
    if (leaving()) return { ok: true, title: savedTitle };
    const trimmed = titleDraft.trim();
    if (trimmed === savedTitle) {
      return { ok: true, title: savedTitle };
    }
    const next = documents.rename(docId, titleDraft, fallbackText);
    if (!next) return { ok: false, title: savedTitle };
    savedTitle = next.title ?? "";
    emit();
    return { ok: true, title: savedTitle };
  };

  const setTitle = (value: string) => {
    titleDraft = value;
    clearTitleTimer();
    if (leaving()) return;
    if (value.trim() === savedTitle) return;
    titleTimer = scheduler.setTimeout(() => {
      titleTimer = undefined;
      flushTitle();
    }, TITLE_SAVE_DELAY);
  };

  // --- versions ------------------------------------------------------------

  const appendReading = async (
    text: string,
    kind: VersionKind,
    pinned = false,
  ): Promise<CaptureOutcome> => {
    if (leaving()) return "skipped";
    // a pin may be shorter than the capture floor: a two-letter palindrome
    // is a real reading
    if (!pinned && !shouldCaptureVersion(text)) {
      return text.length > MAX_VERSION_TEXT ? "too_long" : "skipped";
    }
    const result = await versions.append(docId, { text, kind, pinned });
    const outcome = appendOutcome(result);
    // a failed timeline write is the only outcome that raises a storage
    // warning; a duplicate or too-short reading is a safe no-op
    if (outcome === "failed") callbacks.onFailed?.();
    if (outcome !== "saved") return outcome;
    documents.updateVersionMeta(docId, { count: result.count, bytes: result.bytes });
    versionRevision += 1;
    emit();
    // a boundary version is the replaced draft, not a user-visible capture
    if (kind !== "boundary") callbacks.onCaptured?.(kind);
    return "saved";
  };

  const ensureBaseline = () => {
    if (!baseline || baselineDone) return;
    baselineDone = true;
    void appendReading(latestText, "manual");
  };

  const noteText = (raw: string) => {
    latestText = raw;
    const previous = previousText;
    previousText = raw;
    if (leaving()) return;
    if (previous === null || previous === raw) return;
    dirty = true;
    if (versionTimer !== undefined) {
      scheduler.clearTimeout(versionTimer);
      versionTimer = undefined;
    }
    if (mostlyReplaced(previous, raw)) void appendReading(previous, "boundary");
    if (!shouldCaptureVersion(raw)) return;
    versionTimer = scheduler.setTimeout(() => {
      versionTimer = undefined;
      void appendReading(latestText, "auto");
    }, VERSION_IDLE_MS);
  };

  const flushVersion = () => {
    if (versionTimer !== undefined) {
      scheduler.clearTimeout(versionTimer);
      versionTimer = undefined;
    }
    if (!dirty || leaving()) return;
    void appendReading(latestText, "auto");
  };

  const captureNow = (kind: VersionKind) => appendReading(latestText, kind);
  const saveNow = (): Promise<CaptureOutcome> => {
    const text = adapter.getText();
    // a seeded document nobody has typed in yet is stored but not listed
    if (!leaving() && !documents.meta(docId)) documents.recordReading(docId, text);
    flushBody();
    return appendReading(text, "manual", true);
  };

  const replaceReading = async (reading: {
    text: string;
    content?: JSONContent;
  }): Promise<ReplaceOutcome> => {
    if (leaving()) return "failed";
    const current = adapter.getText();
    if (current !== reading.text) {
      // keep the reading on screen as a version before replacing it; refusing
      // when that copy cannot be kept is the one rule for every restore
      const kept = await appendReading(current, "manual");
      if (kept === "failed" || kept === "too_long") return kept;
    }
    adapter.setContent(reading.content ?? textToDoc(reading.text), { emitUpdate: true });
    return "replaced";
  };

  const setFavorite = async (next: boolean): Promise<boolean> => {
    if (leaving() || !(await documents.setStarred(docId, next))) return false;
    if (starred !== next) {
      starred = next;
      emit();
    }
    return true;
  };

  // --- lifecycle -----------------------------------------------------------

  const handleEditorUpdate = () => scheduleSave();
  const handleBeforeUnload = () => {
    flushBody();
  };
  const handlePageHide = () => {
    flushTitle();
    flushVersion();
  };
  const handleHidden = () => {
    if (storage) flushBody();
    flushTitle();
  };

  const unsubscribers: Array<() => void> = [];
  let started = false;
  let detached = false;

  const start = () => {
    if (started && !detached) return;
    started = true;
    detached = false;
    if (storage) {
      adapter.on("update", handleEditorUpdate);
      adapter.on("destroy", flushBody);
      unsubscribers.push(lifecycle.onBeforeUnload(handleBeforeUnload));
    }
    unsubscribers.push(lifecycle.onPageHide(handlePageHide));
    unsubscribers.push(lifecycle.onHidden(handleHidden));
    ensureBaseline();
  };

  const detach = () => {
    if (detached) return;
    detached = true;
    if (!started) return;
    if (storage) {
      adapter.off("update", handleEditorUpdate);
      adapter.off("destroy", flushBody);
    }
    for (const unsubscribe of unsubscribers) unsubscribe();
    unsubscribers.length = 0;
    flushBody();
    flushTitle();
    flushVersion();
  };

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setCallbacks,
    start,
    detach,
    noteText,
    setTitle,
    flushTitle,
    setFavorite,
    captureNow,
    saveNow,
    replaceReading,
  };
};
