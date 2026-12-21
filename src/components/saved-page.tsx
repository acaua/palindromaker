import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowDownTrayIcon,
  ClipboardDocumentIcon,
  PlusIcon,
  StarIcon,
  TrashIcon,
} from "@heroicons/react/24/solid";
import { StarIcon as StarIconOutline } from "@heroicons/react/24/outline";

import { useAppEnvironment } from "@/components/app-environment-context";
import CopyButton from "@/components/copy-button";
import ImportDialog from "@/components/import-dialog";
import PageHeading from "@/components/page-heading";
import ReaderMain from "@/components/reader-main";
import {
  buttonClass,
  cardClass,
  fieldClass,
  segmentedItemClass,
  segmentedTrackClass,
} from "@/components/ui";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useStorageEstimate } from "@/hooks/use-storage-estimate";
import { useDocuments } from "@/hooks/use-documents";
import { useI18n } from "@/hooks/use-i18n";
import {
  backupNudge,
  buildBackup,
  estimateBackupChars,
  mergeDocuments,
  parseBackup,
  pruneModels,
  serializeBackup,
  MAX_BACKUP_CHARS,
  MAX_COPY_BACKUP_CHARS,
} from "@/lib/backup";
import { normalizeText } from "@/lib/check-palindrome";
import { TRASH_KEY } from "@/lib/content-keys";
import { dayKey } from "@/lib/daily-palindrome";
import { MAX_DOCUMENTS } from "@/lib/documents";
import type { DocumentMeta, DocumentSnapshot } from "@/lib/documents";
import { downloadBlob } from "@/lib/download";
import { formatBytes } from "@/lib/format-bytes";
import { formatCount, interpolate, UI_LANGUAGE_LOCALES } from "@/lib/i18n";
import { startNewDocument } from "@/lib/open-document";
import { formatRelativeTime } from "@/lib/relative-time";
import { saveDocument } from "@/lib/document-session";
import { trashFor } from "@/lib/trash";

// The library has two collections: drafts (autosaved, cleaned up at the cap)
// and saved (the permanent collection). Palindrome status cuts across both.
type Filter = "saved" | "drafts" | "palindromes";

const PAGE_SIZE = 50;

const ACTION = buttonClass({ variant: "link", size: "sm" });

// The library: the saved collection by default, the drafts beside it, and the
// finished palindromes across both. The backup controls live here because
// this is the one page that lists data which exists nowhere else.
export default function SavedPage() {
  const environment = useAppEnvironment();
  const { storage, documents, prefs, windowSession } = environment;
  const { lang, t } = useI18n();
  const navigate = useNavigate();
  const view = useDocuments();
  const storageEstimate = useStorageEstimate(view.raw);
  const trash = useMemo(() => trashFor(storage, documents), [storage, documents]);
  const [trashEntries, setTrashEntries] = useState(() => trash.list());
  const [trashStatus, setTrashStatus] = useState<string | null>(null);
  // Saved is the default view, but a writer with only drafts would land on an
  // empty list right after writing; open on Drafts until something is saved.
  const [filter, setFilter] = useState<Filter>(() =>
    view.index.documents.length > 0 && !view.index.documents.some((meta) => meta.starred)
      ? "drafts"
      : "saved",
  );
  const [query, setQuery] = useState("");
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [searchMatches, setSearchMatches] = useState<{
    needle: string;
    ids: Set<string>;
  } | null>(null);
  const [removed, setRemoved] = useState<DocumentSnapshot[]>([]);
  const [unstarred, setUnstarred] = useState<DocumentMeta | null>(null);
  // a save from Drafts takes the row away; this says where it went
  const [movedToSaved, setMovedToSaved] = useState<DocumentMeta | null>(null);
  const [unreadable, setUnreadable] = useState(0);
  const [importOpen, setImportOpen] = useState(false);
  const [report, setReport] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [backupTooLarge, setBackupTooLarge] = useState(false);
  const [pinWarning, setPinWarning] = useState(false);
  // the row asking "open in another tab — delete anyway?"
  const [liveDelete, setLiveDelete] = useState<DocumentMeta | null>(null);
  const missingRef = useRef(0);
  const undoRef = useRef<HTMLButtonElement>(null);
  const liveConfirmRef = useRef<HTMLButtonElement>(null);
  const liveTriggerRef = useRef<HTMLButtonElement | null>(null);
  const wasLiveDeleteRef = useRef(false);
  const unstarRef = useRef<HTMLButtonElement>(null);
  const viewSavedRef = useRef<HTMLButtonElement>(null);
  const importRef = useRef<HTMLButtonElement>(null);
  const resetTriggerRef = useRef<HTMLButtonElement>(null);
  const resetConfirmRef = useRef<HTMLButtonElement>(null);
  const pageHeadingRef = useRef<HTMLHeadingElement>(null);
  const wasConfirmResetRef = useRef(false);

  const needle = normalizeText(query.trim());
  const debouncedNeedle = useDebouncedValue(needle, 200);

  // a delete can leave an expired entry behind; purge it on the first load
  useEffect(() => {
    void trash.sweep().then(() => setTrashEntries(trash.list()));
  }, [trash]);

  // another tab's delete or restore is a localStorage write, not an index
  // event, so the trash section listens for its own key
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onStorage = (event: StorageEvent) => {
      if (event.key === TRASH_KEY) setTrashEntries(trash.list());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [trash]);

  useEffect(() => {
    if (debouncedNeedle === "") return;
    let cancelled = false;
    void documents
      .search(debouncedNeedle)
      .then((ids) => {
        if (!cancelled) setSearchMatches({ needle: debouncedNeedle, ids });
      })
      .catch(() => {
        if (!cancelled) setSearchMatches({ needle: debouncedNeedle, ids: new Set() });
      });
    return () => {
      cancelled = true;
    };
  }, [documents, debouncedNeedle]);

  // title and the 120-char preview are synchronous; the full-text scan adds
  // the rest of the document after the debounce
  const fullTextIds = needle !== "" && searchMatches?.needle === needle ? searchMatches.ids : null;
  const searching = needle !== "" && searchMatches?.needle !== needle;
  const documentsList = useMemo(
    () =>
      [...view.index.documents]
        .filter((meta) => {
          if (filter === "saved" && !meta.starred) return false;
          if (filter === "drafts" && meta.starred) return false;
          if (filter === "palindromes" && !meta.isPalindrome) return false;
          if (needle === "") return true;
          const title = meta.title ?? "";
          return (
            normalizeText(`${title} ${meta.preview}`).includes(needle) ||
            fullTextIds?.has(meta.id) === true
          );
        })
        .sort((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt)),
    [view.index.documents, filter, needle, fullTextIds],
  );

  const titleOf = (meta: DocumentMeta): string =>
    meta.title ?? (meta.preview || t("editor.untitled"));
  const filtering = needle !== "";
  // the tab itself is empty (not a search with no matches)
  const filterEmpty = documentsList.length === 0 && needle === "";
  const count =
    documentsList.length === 1
      ? interpolate(t(filtering ? "saved.matchOne" : "saved.docOne"), {
          count: formatCount(lang, documentsList.length),
        })
      : interpolate(t(filtering ? "saved.matchMany" : "saved.docMany"), {
          count: formatCount(lang, documentsList.length),
        });
  const draftsCount = view.index.documents.filter((meta) => !meta.starred).length;
  const copyTooLarge = estimateBackupChars(view.index.documents) > MAX_COPY_BACKUP_CHARS;
  const visibleDocuments = documentsList.slice(0, visible);
  const libraryEmpty = view.index.documents.length === 0;

  const fullOfSaved =
    view.index.documents.length >= MAX_DOCUMENTS &&
    view.index.documents.every((meta) => meta.starred);

  const changes = view.index.lastBackupAt
    ? view.index.documents.filter(
        (meta) => Date.parse(meta.updatedAt) > Date.parse(view.index.lastBackupAt!),
      ).length
    : 0;
  const backupLine = view.index.lastBackupAt
    ? `${interpolate(t("saved.lastBackup"), {
        when: formatRelativeTime(view.index.lastBackupAt, lang),
      })}${
        changes > 0
          ? ` · ${interpolate(t("saved.changesSince"), {
              count: formatCount(lang, changes),
            })}`
          : ""
      }`
    : t("saved.neverBackedUp");
  const nudge = backupNudge({
    lastBackupAt: view.index.lastBackupAt,
    documents: view.index.documents,
  });

  // Built lazily on a backup action: listModels reads every document and
  // timeline, and its length against the index is the only way to notice a
  // document whose key can no longer be read.
  const backupJson = async (): Promise<string | null> => {
    const models = await documents.listModels();
    const missingDocuments = Math.max(0, view.index.documents.length - models.length);
    const corruptTimelines = models.filter((model) => model.versionsCorrupt).length;
    const missing = missingDocuments + corruptTimelines;
    missingRef.current = missing;
    setUnreadable(missing);
    const json = serializeBackup(buildBackup({ documents: models, at: new Date().toISOString() }));
    if (json.length > MAX_BACKUP_CHARS) {
      // do not hand out a file the import would refuse
      setBackupTooLarge(true);
      return null;
    }
    setBackupTooLarge(false);
    return json;
  };

  const markBackedUp = () => {
    // a partial backup is not the durable copy; leave the timestamp alone so
    // the library still says it needs one
    if (missingRef.current > 0) return;
    documents.markBackedUp(new Date().toISOString());
    view.refresh();
  };

  const backUp = async () => {
    const json = await backupJson();
    if (!json) return;
    downloadBlob(
      new Blob([json], { type: "application/json" }),
      `palindromaker-documents-${dayKey(new Date())}.json`,
    );
    markBackedUp();
  };

  const copyBackup = async () => (await backupJson()) ?? "";

  const importBackup = async (text: string): Promise<{ ok: boolean; message: string }> => {
    const parsed = parseBackup(text);
    if (!parsed.ok) {
      return {
        ok: false,
        message:
          parsed.reason === "tooLarge"
            ? t("saved.importTooLarge")
            : parsed.reason === "version"
              ? t("saved.importVersion")
              : t("saved.importInvalid"),
      };
    }
    if (view.corrupt) return { ok: false, message: t("saved.importInvalid") };
    const current = await documents.listModels();
    const merged = mergeDocuments(current, parsed.value);
    const pruned = pruneModels(merged.documents);
    const prunedCount = merged.documents.length - pruned.length;
    // an import can add a document while the page is at the cap; keep the
    // document the user is about to return to
    if (!(await documents.importAll(pruned, new Date().toISOString(), prefs.read().lastDocId))) {
      return { ok: false, message: t("saved.importInvalid") };
    }
    view.refresh();
    setReport(
      interpolate(t("saved.importAdded"), {
        added: formatCount(lang, merged.added),
        updated: formatCount(lang, merged.updated),
        skipped: formatCount(lang, merged.skipped),
      }) +
        (prunedCount > 0
          ? ` ${interpolate(
              t(prunedCount === 1 ? "saved.importPrunedOne" : "saved.importPrunedMany"),
              { count: formatCount(lang, prunedCount) },
            )}`
          : ""),
    );
    return { ok: true, message: "" };
  };

  const toggleStar = async (meta: DocumentMeta) => {
    if (meta.starred) {
      if (!(await documents.setStarred(meta.id, false))) return;
      setMovedToSaved(null);
      setUnstarred(meta);
      view.refresh();
      return;
    }
    // Saving keeps the reading as a pinned version first; the star still
    // lands when the snapshot could not, and says so.
    const result = await saveDocument(environment, { id: meta.id });
    if (!result.starred) return;
    setUnstarred(null);
    setMovedToSaved(filter === "drafts" ? meta : null);
    setPinWarning(result.kept === "failed" || result.kept === "too_long");
    view.refresh();
  };

  const undoUnstar = async () => {
    if (!unstarred) return;
    if (!(await documents.setStarred(unstarred.id, true))) return;
    setUnstarred(null);
    view.refresh();
  };

  const remove = async (id: string) => {
    const meta = documents.meta(id);
    if (!meta) return;
    setTrashStatus(null);
    // the pointer goes first: if unindexing fails, the sweep drops a pointer
    // that points at a live document, and the delete never happened
    trash.add({ id, meta });
    const snapshot = await documents.unindex(id);
    if (!snapshot) {
      trash.remove(id);
      return;
    }
    if (prefs.read().lastDocId === id) prefs.write({ lastDocId: "" });
    if (prefs.read().pendingDocId === id) prefs.write({ pendingDocId: "" });
    const session = windowSession.read();
    if (session.currentDocId === id) windowSession.write({ currentDocId: "" });
    if (session.pendingDocId === id) windowSession.write({ pendingDocId: "" });
    setRemoved((previous) => [...previous, snapshot]);
    setTrashEntries(trash.list());
    // drain any pointer the ten-entry cap pushed out; the just-deleted one is
    // fresh and the sweep leaves it alone
    void trash.sweep().then(() => setTrashEntries(trash.list()));
    view.refresh();
  };

  const undo = async () => {
    const snapshot = removed[removed.length - 1];
    if (!snapshot) return;
    if (!(await documents.restore(snapshot))) return;
    trash.remove(snapshot.id);
    setRemoved((previous) => previous.slice(0, -1));
    setTrashEntries(trash.list());
    view.refresh();
  };

  const restoreFromTrash = async (id: string) => {
    const entry = trashEntries.find((item) => item.id === id);
    if (!(await trash.restore(id))) {
      // the pointer may already be gone (content evicted); refresh so the
      // stale row does not sit there looking clickable
      setTrashEntries(trash.list());
      setTrashStatus(t("saved.restoreFailedDoc"));
      return;
    }
    prefs.write({ lastDocId: id });
    if (entry && !entry.meta.starred) {
      setFilter("drafts");
      setTrashStatus(t("saved.restoredToDrafts"));
    } else {
      setTrashStatus(t("saved.restored"));
    }
    setTrashEntries(trash.list());
    view.refresh();
  };

  // focus the one control that can undo the row that just disappeared
  const removedCount = removed.length;
  useEffect(() => {
    if (removedCount > 0) undoRef.current?.focus();
  }, [removedCount]);
  useEffect(() => {
    if (unstarred) unstarRef.current?.focus();
  }, [unstarred]);
  useEffect(() => {
    if (movedToSaved) viewSavedRef.current?.focus();
  }, [movedToSaved]);

  // The reset trigger is replaced by its confirmation; keep keyboard focus
  // on the action and return it when the step closes.
  useEffect(() => {
    if (confirmReset) resetConfirmRef.current?.focus();
    else if (wasConfirmResetRef.current) resetTriggerRef.current?.focus();
    wasConfirmResetRef.current = confirmReset;
  }, [confirmReset]);

  // Same for the live-delete warning: focus the confirm, and return to the
  // row's Delete button when it is cancelled.
  useEffect(() => {
    if (liveDelete) {
      wasLiveDeleteRef.current = true;
      liveConfirmRef.current?.focus();
    } else if (wasLiveDeleteRef.current) {
      wasLiveDeleteRef.current = false;
      liveTriggerRef.current?.focus();
    }
  }, [liveDelete]);

  // The reader loads the document by id, so a long document can be read
  // without putting its text in the URL or hitting the share-length cap.
  const read = (meta: DocumentMeta) => {
    void navigate({ to: "/p", search: { doc: meta.id } });
  };

  const newDocument = async () => {
    const id = await startNewDocument(environment, lang);
    if (id) void navigate({ to: "/d/$id", params: { id } });
  };

  // A document being edited in another live tab is still deletable, but
  // warns first: its tab will fork a fresh copy on the next save.
  const beginDelete = async (meta: DocumentMeta, trigger: HTMLButtonElement) => {
    if (await environment.presence.isLiveElsewhere(meta.id)) {
      liveTriggerRef.current = trigger;
      setLiveDelete(meta);
      return;
    }
    setLiveDelete(null);
    await remove(meta.id);
  };

  const confirmLiveDelete = async (meta: DocumentMeta) => {
    setLiveDelete(null);
    await remove(meta.id);
  };

  // the zero-document case has its own compact panel, so this only covers a
  // filter or search with no matches
  const emptyMessage = searching
    ? t("saved.searching")
    : needle !== ""
      ? t("saved.emptySearch")
      : filter === "palindromes"
        ? t("saved.emptyPalindromes")
        : filter === "saved"
          ? t("saved.emptySavedWithDrafts")
          : t("saved.emptyDrafts");

  // a live document owns its content: the 60-second settle window must not
  // show it as "Recently deleted"
  const visibleTrash = trashEntries.filter((entry) => documents.meta(entry.id) === null);

  return (
    <ReaderMain>
      <div className="mx-auto w-full max-w-3xl">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <PageHeading headingRef={pageHeadingRef}>{t("saved.title")}</PageHeading>
            {!libraryEmpty && (
              <p className="mt-2 max-w-2xl text-sm leading-6 text-gray-600 md:text-base md:leading-7">
                {t("saved.hint")}
              </p>
            )}
            {pinWarning && (
              <p role="alert" className="mt-2 text-sm text-amber-800">
                {t("save.savedNoVersion")}
              </p>
            )}
            {report && (
              <p role="status" className="mt-2 text-sm text-green-800">
                {report}
              </p>
            )}
          </div>
          {!libraryEmpty && (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => void newDocument()} className={buttonClass()}>
                <PlusIcon aria-hidden="true" className="h-4 w-4" />
                {t("saved.new")}
              </button>
              <a
                href="/"
                target="_blank"
                rel="noopener noreferrer"
                title={t("saved.newWindowHint")}
                className={buttonClass({ variant: "secondary" })}
              >
                {t("saved.newWindow")}
              </a>
              <button
                ref={importRef}
                type="button"
                onClick={() => {
                  setImportOpen(true);
                  setReport(null);
                }}
                className={buttonClass({ variant: "secondary" })}
              >
                {t("saved.import")}
              </button>
            </div>
          )}
        </div>

        {!storage ? (
          <p role="alert" className="mt-5 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
            {t("saved.storageUnavailable")}
          </p>
        ) : view.corrupt ? (
          <section className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4">
            <p role="alert" className="text-sm text-amber-900">
              {t("saved.corrupt")}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  downloadBlob(
                    new Blob([view.raw ?? ""], { type: "text/plain" }),
                    "palindromaker-documents-raw.txt",
                  )
                }
                className={ACTION}
              >
                {t("saved.exportRaw")}
              </button>
              {confirmReset ? (
                <>
                  <button
                    ref={resetConfirmRef}
                    type="button"
                    onClick={() => {
                      void documents.clear().then(() => {
                        prefs.write({ lastDocId: "", pendingDocId: "" });
                        windowSession.write({ currentDocId: "", pendingDocId: "" });
                        setConfirmReset(false);
                        view.refresh();
                        // the corrupt section disappears with its trigger;
                        // land on the page heading instead of the body
                        pageHeadingRef.current?.focus();
                      });
                    }}
                    className="rounded-lg bg-red-600 px-3 py-2 text-sm font-medium text-white hover:bg-red-700 max-md:min-h-11"
                  >
                    {t("saved.resetConfirm")}
                  </button>
                  <button type="button" onClick={() => setConfirmReset(false)} className={ACTION}>
                    {t("saved.cancel")}
                  </button>
                </>
              ) : (
                <button
                  ref={resetTriggerRef}
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className={buttonClass({ variant: "danger" })}
                >
                  {t("saved.reset")}
                </button>
              )}
            </div>
          </section>
        ) : (
          <>
            {libraryEmpty ? (
              <section className={`mt-5 p-5 ${cardClass}`}>
                <p role="status" className="max-w-2xl text-sm leading-6 text-gray-600">
                  {t("saved.empty")}
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void newDocument()}
                    className={buttonClass()}
                  >
                    <PlusIcon aria-hidden="true" className="h-4 w-4" />
                    {t("saved.new")}
                  </button>
                  <a
                    href="/"
                    target="_blank"
                    rel="noopener noreferrer"
                    title={t("saved.newWindowHint")}
                    className={buttonClass({ variant: "secondary" })}
                  >
                    {t("saved.newWindow")}
                  </a>
                  <button
                    ref={importRef}
                    type="button"
                    onClick={() => {
                      setImportOpen(true);
                      setReport(null);
                    }}
                    className={buttonClass({ variant: "secondary" })}
                  >
                    {t("saved.import")}
                  </button>
                </div>
              </section>
            ) : (
              <>
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                  <div
                    role="group"
                    aria-label={t("saved.filterAria")}
                    className={segmentedTrackClass}
                  >
                    {(["saved", "drafts", "palindromes"] as const).map((option) => (
                      <button
                        key={option}
                        type="button"
                        aria-pressed={filter === option}
                        onClick={() => {
                          setFilter(option);
                          setMovedToSaved(null);
                          setVisible(PAGE_SIZE);
                        }}
                        className={segmentedItemClass(filter === option)}
                      >
                        {option === "saved"
                          ? t("saved.filterSaved")
                          : option === "drafts"
                            ? t("saved.filterDrafts")
                            : t("saved.filterPalindromes")}
                      </button>
                    ))}
                  </div>
                  {!filterEmpty && (
                    <p role="status" className="text-sm text-gray-600">
                      {count}
                    </p>
                  )}
                </div>

                {/* an empty tab has nothing to search or count */}
                {!filterEmpty && (
                  <label className="mt-3 block">
                    <span className="sr-only">{t("saved.search")}</span>
                    <input
                      type="search"
                      value={query}
                      onChange={(event) => {
                        setQuery(event.target.value);
                        setVisible(PAGE_SIZE);
                      }}
                      placeholder={t("saved.search")}
                      className={`${fieldClass} w-full`}
                    />
                  </label>
                )}
                {searching && documentsList.length > 0 && (
                  <p role="status" className="mt-1 text-xs text-gray-500">
                    {t("saved.searching")}
                  </p>
                )}

                {unstarred && (
                  <p
                    role="status"
                    className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-gray-100 px-3 py-2 text-sm text-gray-700"
                  >
                    {t("saved.movedToDrafts")}
                    <button
                      ref={unstarRef}
                      type="button"
                      onClick={() => void undoUnstar()}
                      className={ACTION}
                    >
                      {t("saved.undo")}
                    </button>
                  </p>
                )}

                {movedToSaved && (
                  <p
                    role="status"
                    className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-gray-100 px-3 py-2 text-sm text-gray-700"
                  >
                    {t("saved.movedToSaved")}
                    <button
                      ref={viewSavedRef}
                      type="button"
                      onClick={() => {
                        setFilter("saved");
                        setMovedToSaved(null);
                        setVisible(PAGE_SIZE);
                      }}
                      className={ACTION}
                    >
                      {t("saved.viewSaved")}
                    </button>
                  </p>
                )}

                {documentsList.length === 0 ? (
                  <div className="mt-6">
                    <p role="status" className="text-sm text-gray-500">
                      {emptyMessage}
                    </p>
                    {filter === "saved" && draftsCount > 0 && needle === "" && (
                      <button
                        type="button"
                        onClick={() => {
                          setFilter("drafts");
                          setVisible(PAGE_SIZE);
                        }}
                        className={`mt-2 ${ACTION}`}
                      >
                        {t("saved.viewDrafts")}
                      </button>
                    )}
                  </div>
                ) : (
                  <ul className="mt-3 list-none space-y-2 p-0">
                    {visibleDocuments.map((meta) => (
                      <li key={meta.id} className={`p-4 ${cardClass}`}>
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <Link
                              to="/d/$id"
                              params={{ id: meta.id }}
                              className="line-clamp-2 break-words text-sm font-semibold text-gray-900 hover:text-violet-700"
                            >
                              {titleOf(meta)}
                            </Link>
                            {meta.title !== null && meta.preview !== "" && (
                              <p className="mt-1 line-clamp-2 whitespace-pre-wrap break-words text-xs text-gray-600">
                                {meta.preview}
                              </p>
                            )}
                            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-gray-500">
                              <span>{formatRelativeTime(meta.updatedAt, lang)}</span>
                              {meta.isPalindrome && (
                                <span className="rounded-full bg-green-100 px-2 py-0.5 font-medium text-green-800">
                                  {t("saved.palindromeBadge")}
                                </span>
                              )}
                              <span>
                                {meta.versionCount === 1
                                  ? interpolate(t("saved.versionsOne"), {
                                      count: formatCount(lang, meta.versionCount),
                                    })
                                  : interpolate(t("saved.versionsMany"), {
                                      count: formatCount(lang, meta.versionCount),
                                    })}
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            aria-pressed={meta.starred}
                            aria-label={interpolate(
                              t(meta.starred ? "saved.unstarDoc" : "saved.starDoc"),
                              { title: titleOf(meta) },
                            )}
                            title={interpolate(
                              t(meta.starred ? "saved.unstarDoc" : "saved.starDoc"),
                              { title: titleOf(meta) },
                            )}
                            onClick={() => void toggleStar(meta)}
                            className="rounded-lg p-1.5 text-amber-500 hover:bg-gray-100 max-md:min-h-11 max-md:min-w-11"
                          >
                            {meta.starred ? (
                              <StarIcon aria-hidden="true" className="h-5 w-5" />
                            ) : (
                              <StarIconOutline aria-hidden="true" className="h-5 w-5" />
                            )}
                          </button>
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-1">
                          {meta.letterCount > 0 && (
                            <button
                              type="button"
                              aria-label={interpolate(t("saved.readDoc"), {
                                title: titleOf(meta),
                              })}
                              onClick={() => read(meta)}
                              className={ACTION}
                            >
                              {t("saved.read")}
                            </button>
                          )}
                          <a
                            href={`/d/${meta.id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={interpolate(t("saved.openWindowDoc"), {
                              title: titleOf(meta),
                            })}
                            title={interpolate(t("saved.openWindowDoc"), { title: titleOf(meta) })}
                            className={ACTION}
                          >
                            {t("saved.newWindow")}
                          </a>
                          <button
                            type="button"
                            aria-label={interpolate(t("saved.deleteDoc"), {
                              title: titleOf(meta),
                            })}
                            onClick={(event) => void beginDelete(meta, event.currentTarget)}
                            className={`ml-auto ${buttonClass({ variant: "danger", size: "sm" })}`}
                          >
                            <TrashIcon aria-hidden="true" className="h-4 w-4" />
                            {t("saved.delete")}
                          </button>
                        </div>
                        {liveDelete?.id === meta.id && (
                          <div
                            role="alert"
                            className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"
                          >
                            <span className="min-w-0 flex-1">{t("saved.deleteLive")}</span>
                            <button
                              ref={liveConfirmRef}
                              type="button"
                              onClick={() => void confirmLiveDelete(meta)}
                              className={buttonClass({ variant: "danger", size: "sm" })}
                            >
                              {t("saved.deleteLiveConfirm")}
                            </button>
                            <button
                              type="button"
                              onClick={() => setLiveDelete(null)}
                              className={buttonClass({ variant: "ghost", size: "sm" })}
                            >
                              {t("saved.cancel")}
                            </button>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}

                {documentsList.length > visible && (
                  <p className="mt-3">
                    <button
                      type="button"
                      onClick={() => setVisible((value) => value + PAGE_SIZE)}
                      className={ACTION}
                    >
                      {t("saved.showMore")}
                    </button>
                  </p>
                )}
              </>
            )}

            {removed.length > 0 && (
              <p
                role="status"
                className="mt-4 flex flex-wrap items-center gap-2 rounded-lg bg-gray-100 px-3 py-2 text-sm text-gray-700"
              >
                {removed.length === 1
                  ? t("saved.deleted")
                  : interpolate(t("saved.deletedMany"), {
                      count: formatCount(lang, removed.length),
                    })}
                <button ref={undoRef} type="button" onClick={() => void undo()} className={ACTION}>
                  {t("saved.undo")}
                </button>
              </p>
            )}

            {trashStatus && (
              <p role="status" className="mt-4 text-sm text-gray-600">
                {trashStatus}
              </p>
            )}

            {visibleTrash.length > 0 && (
              <section className={`mt-5 p-4 ${cardClass}`}>
                <h2 className="text-base font-semibold text-gray-900">
                  {t("saved.recentlyDeleted")}
                </h2>
                <ul className="mt-2 list-none space-y-2 p-0">
                  {visibleTrash.map((entry) => (
                    <li
                      key={entry.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-gray-50 p-3"
                    >
                      <div className="min-w-0">
                        <p className="line-clamp-2 break-words text-sm text-gray-900">
                          {entry.meta.title ?? entry.meta.preview}
                        </p>
                        <p className="mt-0.5 text-xs text-gray-500">
                          {formatRelativeTime(entry.deletedAt, lang)}
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-label={interpolate(t("saved.restoreDeletedDoc"), {
                          title: entry.meta.title ?? (entry.meta.preview || t("editor.untitled")),
                        })}
                        onClick={() => void restoreFromTrash(entry.id)}
                        className={ACTION}
                      >
                        {t("saved.restoreDeleted")}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* Backup and storage live below the documents: they matter when
                something could be lost, not before the writing itself. */}
            {!libraryEmpty && (
              <section aria-label={t("saved.backup")} className={`mt-6 p-4 ${cardClass}`}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm text-gray-700">{backupLine}</p>
                    <p className="mt-0.5 text-xs text-gray-500">{t("saved.backupHint")}</p>
                    {nudge && (
                      <p className="mt-0.5 text-xs text-violet-700">
                        {t(nudge === "stale" ? "saved.backupNudgeStale" : "saved.backupNudgeGrown")}
                      </p>
                    )}
                    {storageEstimate && (
                      <p className="mt-0.5 text-xs text-gray-500">
                        {interpolate(
                          t(
                            storageEstimate.quota > 0
                              ? "saved.storageUsage"
                              : "saved.storageUsageNoQuota",
                          ),
                          {
                            used: formatBytes(storageEstimate.usage, UI_LANGUAGE_LOCALES[lang]),
                            quota: formatBytes(storageEstimate.quota, UI_LANGUAGE_LOCALES[lang]),
                          },
                        )}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void backUp()}
                      className={buttonClass({ variant: "secondary" })}
                    >
                      <ArrowDownTrayIcon aria-hidden="true" className="h-4 w-4 text-gray-500" />
                      {t("saved.backup")}
                    </button>
                    <CopyButton
                      label={t("saved.copyBackup")}
                      title={copyTooLarge ? t("saved.copyTooLarge") : t("saved.copyBackup")}
                      copiedLabel={t("share.copied")}
                      failedLabel={t("share.copyFailed")}
                      getText={copyBackup}
                      onCopied={markBackedUp}
                      disabled={copyTooLarge}
                      variant="secondary"
                      icon={
                        <ClipboardDocumentIcon
                          aria-hidden="true"
                          className="h-4 w-4 text-gray-500"
                        />
                      }
                    />
                  </div>
                </div>
                {unreadable > 0 && (
                  <p role="alert" className="mt-2 text-sm text-amber-800">
                    {interpolate(
                      t(
                        unreadable === 1
                          ? "saved.unreadableBackupOne"
                          : "saved.unreadableBackupMany",
                      ),
                      { count: formatCount(lang, unreadable) },
                    )}
                  </p>
                )}
                {backupTooLarge && (
                  <p role="alert" className="mt-2 text-sm text-amber-800">
                    {t("saved.backupTooLarge")}
                  </p>
                )}
                {fullOfSaved && (
                  <p role="status" className="mt-2 text-sm text-amber-800">
                    {t("saved.fullNotice")}
                  </p>
                )}
              </section>
            )}
          </>
        )}
      </div>

      {importOpen && (
        <ImportDialog
          onClose={() => {
            setImportOpen(false);
            // after the modal has closed and the dialog has unmounted, return
            // focus to the control that opened it
            window.setTimeout(() => importRef.current?.focus(), 0);
          }}
          onImport={importBackup}
        />
      )}
    </ReaderMain>
  );
}
