import type { JSONContent } from "@tiptap/core";
import type { Schema } from "@tiptap/pm/model";

import { clearConflictCopy, readConflictCopy, writeConflictCopy } from "@/lib/conflict-recovery";
import type { ConflictCopy } from "@/lib/conflict-recovery";
import type { ContentBackend } from "@/lib/content-backend";
import { docRevisionKey } from "@/lib/content-keys";
import type { DocumentsStore } from "@/lib/documents";
import { clearJournal, readJournal } from "@/lib/journal";
import { textToDoc } from "@/lib/share-link";
import type { StorageLike } from "@/lib/storage";
import { readStoredDocument, revisionOfRaw } from "@/lib/stored-document";
import type { StoredDocument } from "@/lib/stored-document";
import { writeStoredDocument } from "@/lib/stored-write";
import { mostlyReplaced, shouldCaptureVersion, VERSION_IDLE_MS } from "@/lib/version-policy";
import { MAX_VERSION_TEXT, appendOutcome } from "@/lib/versions";
import type { AppendOutcome, VersionKind, VersionsStore } from "@/lib/versions";

// One open document's session: the rules that keep a reading durable while it
// is being edited. It owns the debounced body and title saves, the star's
// pinned version, version capture, snapshot-before-replace and the conflict
// recovery copy — behind one small interface, free of React and TipTap. The
// editor binds a DocumentAdapter and the React hook; the library shares the
// same save command.
//
// It stops at the stored-write seam: the record write, the index, and the
// timeline store are dependencies, not part of this module.

export const BODY_SAVE_DELAY = 500;
export const TITLE_SAVE_DELAY = 400;

export type ConflictChoice = "theirs" | "mine";

// Conflict recovery is also in conflict-recovery.ts's vocabulary; the choice
// is the user's answer to the notice.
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
  onStorage: (handler: (event: Event) => void) => () => void;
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
  onStorage: (handler) => onWindow("storage", handler),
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

export interface SaveDocumentResult {
  starred: boolean;
  kept: AppendOutcome;
}

// The one "saving a document keeps its current reading" command: the star
// lands first and the pinned version follows, so a pin failure never costs
// the star. The editor's session and the library both use this.
export const saveDocument = async (
  { documents, versions }: { documents: DocumentsStore; versions: VersionsStore },
  { id, text }: { id: string; text?: string },
): Promise<SaveDocumentResult> => {
  const starred = await documents.setStarred(id, true);
  // the editor passes its live text; the library lets the stored copy speak
  const current = text ?? (await documents.readText(id));
  let kept: AppendOutcome = "skipped";
  if (starred && current !== null) {
    const result = await versions.append(id, { text: current, kind: "manual", pinned: true });
    kept = appendOutcome(result);
    if (result.appended) {
      documents.updateVersionMeta(id, { count: result.count, bytes: result.bytes });
    }
  }
  return { starred, kept };
};

export type CaptureOutcome = AppendOutcome;

export type ReplaceOutcome = "replaced" | "failed" | "too_long";

export type SetSavedOutcome =
  | { status: "unavailable" }
  | { status: "removed" }
  | { status: "saved"; kept: AppendOutcome; alreadyStarred: boolean };

export interface TitleSaveResult {
  ok: boolean;
  // the title the store now holds (unchanged when the write failed)
  title: string;
}

export interface DocumentSessionSnapshot {
  conflict: boolean;
  starred: boolean;
  recoveryCopy: ConflictCopy | null;
  versionRevision: number;
  savedTitle: string;
}

export interface SessionCallbacks {
  onSaved?: () => void;
  onSaveError?: () => void;
  onCaptured?: (kind: VersionKind) => void;
  onFailed?: () => void;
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
  setSaved: (next: boolean) => Promise<SetSavedOutcome>;
  resolveConflict: (choice: ConflictChoice) => void;
  discardRecoveryCopy: () => void;
  recoverRecoveryCopy: () => Promise<ReplaceOutcome>;
  captureNow: (kind: VersionKind) => Promise<CaptureOutcome>;
  saveVersion: () => Promise<CaptureOutcome>;
  replaceReading: (reading: { text: string; content?: JSONContent }) => Promise<ReplaceOutcome>;
}

type RebaseTarget = { revision: string | null } | "re-read";

export const createDocumentSession = (options: DocumentSessionOptions): DocumentSession => {
  const {
    docId,
    revision,
    storage,
    backend,
    schema,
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
  };
  const setCallbacks = (next: SessionCallbacks) => {
    callbacks = next;
  };

  const revisionKey = docRevisionKey(docId);
  let syncedWith = revision;
  let editedHere = false;
  let conflicted = false;
  let inFlight = false;
  let queued = false;
  // Invalidates an async adopt (a storage-event read or choosing "theirs")
  // when a newer event, a local edit or a save starts.
  let adoptToken = 0;
  // Where "keep mine" should rebase. It starts as a re-read so a conflict
  // raised before the first save still resolves against the record.
  let rebaseOn: RebaseTarget = "re-read";

  let starred = options.starred;
  let recoveryCopy = readConflictCopy(storage, docId);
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
    conflict: conflicted,
    starred,
    recoveryCopy,
    versionRevision,
    savedTitle,
  };

  const emit = () => {
    snapshot = { conflict: conflicted, starred, recoveryCopy, versionRevision, savedTitle };
    for (const listener of Array.from(listeners)) listener();
  };

  const sameRecoveryCopy = (left: ConflictCopy | null, right: ConflictCopy | null): boolean => {
    if (left === right) return true;
    if (!left || !right) return false;
    return left.at === right.at && left.text === right.text;
  };

  const syncRecoveryCopy = (next: ConflictCopy | null) => {
    if (sameRecoveryCopy(recoveryCopy, next)) return;
    recoveryCopy = next;
    emit();
  };

  const rememberMine = () => {
    writeConflictCopy(storage, docId, { text: adapter.getText(), doc: adapter.getJSON() });
    // the snapshot follows what the store actually holds
    syncRecoveryCopy(readConflictCopy(storage, docId));
  };

  const rememberIfConflicted = () => {
    if (conflicted) rememberMine();
  };

  // whether the stored copy was written by this session's conflict; a copy
  // read at mount is an unanswered offer and is never cleared incidentally
  let recoveryOwnedByConflict = false;

  const raiseConflict = (rebase: RebaseTarget) => {
    adoptToken += 1;
    rebaseOn = rebase;
    recoveryOwnedByConflict = true;
    rememberMine();
    queued = false;
    if (conflicted) return;
    conflicted = true;
    emit();
  };

  const adopt = (stored: StoredDocument) => {
    adoptToken += 1;
    // emitUpdate: false — the content now matches storage
    adapter.setContent(stored.doc, { emitUpdate: false });
    syncedWith = stored.revision;
    editedHere = false;
    queued = false;
    let changed = conflicted;
    conflicted = false;
    if (recoveryOwnedByConflict) {
      clearConflictCopy(storage, docId);
      recoveryOwnedByConflict = false;
      if (recoveryCopy !== null) {
        recoveryCopy = null;
        changed = true;
      }
    }
    if (readJournal(storage, docId)) clearJournal(storage, docId);
    if (changed) emit();
  };

  const save = () => {
    if (!storage) return;
    if (conflicted) {
      // refresh the recovery copy with the text typed after the conflict
      rememberMine();
      return;
    }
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
        if (result.status === "conflict") {
          raiseConflict({ revision: result.currentRevision });
          return;
        }
        if (result.status !== "written") {
          callbacks.onSaveError?.();
          queued = false;
          return;
        }
        syncedWith = result.stored.revision;
        if (recoveryOwnedByConflict) {
          clearConflictCopy(storage, docId);
          recoveryOwnedByConflict = false;
          syncRecoveryCopy(null);
        }
        // the index meta follows the reading that actually landed
        documents.recordReading(docId, result.stored.text);
        callbacks.onSaved?.();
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
    if (bodyTimer === undefined) return;
    scheduler.clearTimeout(bodyTimer);
    bodyTimer = undefined;
    save();
  };

  const scheduleSave = () => {
    if (!storage) return;
    adoptToken += 1;
    editedHere = true;
    if (bodyTimer !== undefined) scheduler.clearTimeout(bodyTimer);
    bodyTimer = scheduler.setTimeout(() => {
      bodyTimer = undefined;
      save();
    }, BODY_SAVE_DELAY);
  };

  // Adopt an incoming copy only if no newer event, local edit or save has
  // happened since the read started.
  const adoptWhenStillUntouched = (stored: StoredDocument | null) => {
    if (editedHere || inFlight || conflicted) {
      if (!conflicted) raiseConflict("re-read");
      return;
    }
    if (stored) adopt(stored);
  };

  const handleStorage = (event: Event) => {
    if ((event as StorageEvent).key !== revisionKey) return;
    if (editedHere || inFlight || conflicted) {
      if (!conflicted) raiseConflict("re-read");
      return;
    }
    const token = ++adoptToken;
    void readStoredDocument(backend, schema, docId).then((incoming) => {
      if (token !== adoptToken) return;
      adoptWhenStillUntouched(incoming);
    });
  };

  const resolveConflict = (choice: ConflictChoice) => {
    if (!storage) return;
    const wasConflicted = conflicted;
    conflicted = false;
    if (wasConflicted) emit();
    if (choice === "theirs") {
      clearJournal(storage, docId);
      // Discarding the local side makes this tab untouched again; a read
      // that resolves after new typing is invalidated by the token/check.
      editedHere = false;
      const token = ++adoptToken;
      void readStoredDocument(backend, schema, docId).then((incoming) => {
        if (token !== adoptToken) return;
        adoptWhenStillUntouched(incoming);
      });
      return;
    }
    // Keep this tab's text, but rebase on whatever the other tab stored so
    // the compare-and-write can succeed instead of conflicting again.
    const target = rebaseOn;
    void (async () => {
      syncedWith =
        target === "re-read" ? revisionOfRaw(await backend.readDoc(docId)) : target.revision;
      editedHere = true;
      scheduleSave();
    })();
  };

  // --- title ---------------------------------------------------------------

  const clearTitleTimer = () => {
    if (titleTimer === undefined) return;
    scheduler.clearTimeout(titleTimer);
    titleTimer = undefined;
  };

  const flushTitle = (): TitleSaveResult => {
    clearTitleTimer();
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
    if (!dirty) return;
    void appendReading(latestText, "auto");
  };

  const captureNow = (kind: VersionKind) => appendReading(latestText, kind);
  const saveVersion = () => captureNow("manual");

  const replaceReading = async (reading: {
    text: string;
    content?: JSONContent;
  }): Promise<ReplaceOutcome> => {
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

  // --- save / collection ---------------------------------------------------

  const setSaved = async (next: boolean): Promise<SetSavedOutcome> => {
    if (!next) {
      const ok = await documents.setStarred(docId, false);
      if (!ok) return { status: "unavailable" };
      if (starred) {
        starred = false;
        emit();
      }
      return { status: "removed" };
    }
    const alreadyStarred = starred;
    const saved = await saveDocument(
      { documents, versions },
      { id: docId, text: adapter.getText() },
    );
    if (!saved.starred) return { status: "unavailable" };
    if (!starred) {
      starred = true;
      emit();
    }
    if (saved.kept === "saved") {
      versionRevision += 1;
      emit();
      callbacks.onCaptured?.("manual");
    }
    if (saved.kept === "failed" || saved.kept === "too_long") callbacks.onFailed?.();
    return { status: "saved", kept: saved.kept, alreadyStarred };
  };

  // --- conflict recovery copy ---------------------------------------------

  const discardRecoveryCopy = () => {
    clearConflictCopy(storage, docId);
    recoveryOwnedByConflict = false;
    syncRecoveryCopy(null);
  };

  const recoverRecoveryCopy = async (): Promise<ReplaceOutcome> => {
    // the store is authoritative; the snapshot is only the fallback
    const copy = readConflictCopy(storage, docId) ?? recoveryCopy;
    if (!copy) return "failed";
    syncRecoveryCopy(copy);
    const outcome = await replaceReading({ text: copy.text, content: copy.doc });
    if (outcome === "replaced") {
      clearConflictCopy(storage, docId);
      recoveryOwnedByConflict = false;
      syncRecoveryCopy(null);
    }
    return outcome;
  };

  // --- lifecycle -----------------------------------------------------------

  const handleEditorUpdate = () => scheduleSave();
  const handleBeforeUnload = () => {
    flushBody();
    rememberIfConflicted();
  };
  const handlePageHide = () => {
    flushTitle();
    flushVersion();
  };
  const handleHidden = () => {
    if (storage) {
      flushBody();
      rememberIfConflicted();
    }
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
      unsubscribers.push(lifecycle.onStorage(handleStorage));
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
    rememberIfConflicted();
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
    setSaved,
    resolveConflict,
    discardRecoveryCopy,
    recoverRecoveryCopy,
    captureNow,
    saveVersion,
    replaceReading,
  };
};
