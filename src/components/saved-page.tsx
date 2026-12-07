import { useMemo, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowDownTrayIcon,
  ArrowUpTrayIcon,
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
import { useDocuments } from "@/hooks/use-documents";
import { useI18n } from "@/hooks/use-i18n";
import {
  mergeDocuments,
  parseBackup,
  pruneModels,
  serializeBackup,
  buildBackup,
} from "@/lib/backup";
import { normalizeText } from "@/lib/check-palindrome";
import { dayKey } from "@/lib/daily-palindrome";
import { MAX_DOCUMENTS } from "@/lib/documents";
import type { DocumentMeta, DocumentSnapshot } from "@/lib/documents";
import { downloadBlob } from "@/lib/download";
import { formatCount, interpolate } from "@/lib/i18n";
import { createLocalDocument } from "@/lib/open-document";
import { formatRelativeTime } from "@/lib/relative-time";
import { MAX_SHARE_TEXT, textHash } from "@/lib/share-link";

type Filter = "all" | "saved" | "palindromes";

const ACTION =
  "inline-flex items-center rounded-lg px-2 py-1.5 text-sm font-medium text-violet-700 hover:bg-gray-100 max-md:min-h-11";

// The library: every local document, the saved ones, and the finished
// palindromes. The backup controls live here because this is the one page
// that lists data which exists nowhere else.
export default function SavedPage() {
  const environment = useAppEnvironment();
  const { storage, documents } = environment;
  const { lang, t } = useI18n();
  const navigate = useNavigate();
  const view = useDocuments();
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [removed, setRemoved] = useState<DocumentSnapshot | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [report, setReport] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const needle = normalizeText(query.trim());
  const documentsList = useMemo(
    () =>
      [...view.index.documents]
        .filter((meta) => {
          if (filter === "saved" && !meta.starred) return false;
          if (filter === "palindromes" && !meta.isPalindrome) return false;
          if (needle === "") return true;
          const title = meta.title ?? "";
          return normalizeText(`${title} ${meta.preview}`).includes(needle);
        })
        .sort((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt)),
    [view.index.documents, filter, needle],
  );

  const titleOf = (meta: DocumentMeta): string =>
    meta.title ?? (meta.preview || t("editor.untitled"));
  const filtering = filter !== "all" || needle !== "";
  const count =
    documentsList.length === 1
      ? interpolate(t(filtering ? "saved.matchOne" : "saved.docOne"), {
          count: formatCount(lang, documentsList.length),
        })
      : interpolate(t(filtering ? "saved.matchMany" : "saved.docMany"), {
          count: formatCount(lang, documentsList.length),
        });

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

  const backupJson = () =>
    serializeBackup(
      buildBackup({ documents: documents.listModels(), at: new Date().toISOString() }),
    );

  const backUp = () => {
    downloadBlob(
      new Blob([backupJson()], { type: "application/json" }),
      `palindromaker-documents-${dayKey(new Date())}.json`,
    );
    documents.markBackedUp(new Date().toISOString());
    view.refresh();
  };

  const importBackup = (text: string): { ok: boolean; message: string } => {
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
    const merged = mergeDocuments(documents.listModels(), parsed.value);
    const pruned = pruneModels(merged.documents);
    if (!documents.importAll(pruned, new Date().toISOString())) {
      return { ok: false, message: t("saved.importInvalid") };
    }
    view.refresh();
    setReport(
      interpolate(t("saved.importAdded"), {
        added: formatCount(lang, merged.added),
        updated: formatCount(lang, merged.updated),
        skipped: formatCount(lang, merged.skipped),
      }),
    );
    return { ok: true, message: "" };
  };

  const toggleStar = (meta: DocumentMeta) => {
    documents.setStarred(meta.id, !meta.starred);
    view.refresh();
  };

  const remove = (id: string) => {
    const snapshot = documents.remove(id);
    if (!snapshot) return;
    setRemoved(snapshot);
    view.refresh();
  };

  const undo = () => {
    if (!removed) return;
    documents.restore(removed);
    setRemoved(null);
    view.refresh();
  };

  const read = (meta: DocumentMeta) => {
    const text = documents.readText(meta.id);
    if (text === null || text.length > MAX_SHARE_TEXT) return;
    void navigate({ to: "/p", hash: textHash(text) });
  };

  const newDocument = () => {
    const id = createLocalDocument(environment, "");
    void navigate({ to: "/d/$id", params: { id } });
  };

  return (
    <ReaderMain>
      <div className="mx-auto w-full max-w-3xl">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <PageHeading>{t("saved.title")}</PageHeading>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-gray-600 md:text-base md:leading-7">
              {t("saved.hint")}
            </p>
          </div>
          <button
            type="button"
            onClick={newDocument}
            className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-2 text-sm font-medium text-white hover:bg-violet-700 max-md:min-h-11"
          >
            <PlusIcon aria-hidden="true" className="h-4 w-4" />
            {t("saved.new")}
          </button>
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
                    type="button"
                    onClick={() => {
                      documents.reset();
                      setConfirmReset(false);
                      view.refresh();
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
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="rounded-lg px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 max-md:min-h-11"
                >
                  {t("saved.reset")}
                </button>
              )}
            </div>
          </section>
        ) : (
          <>
            <section className="mt-5 rounded-xl bg-white p-4 shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm text-gray-700">{backupLine}</p>
                  <p className="mt-0.5 text-xs text-gray-500">{t("saved.backupHint")}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={backUp}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-2 text-sm font-medium text-white hover:bg-violet-700 max-md:min-h-11"
                  >
                    <ArrowDownTrayIcon aria-hidden="true" className="h-4 w-4" />
                    {t("saved.backup")}
                  </button>
                  <CopyButton
                    label={t("saved.copyBackup")}
                    title={t("saved.copyBackup")}
                    copiedLabel={t("share.copied")}
                    getText={backupJson}
                    icon={<ArrowUpTrayIcon aria-hidden="true" className="h-4 w-4 text-gray-500" />}
                    className="max-md:min-h-11"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setImportOpen(true);
                      setReport(null);
                    }}
                    className={ACTION}
                  >
                    {t("saved.import")}
                  </button>
                </div>
              </div>
              {report && (
                <p role="status" className="mt-2 text-sm text-green-800">
                  {report}
                </p>
              )}
              {fullOfSaved && (
                <p role="status" className="mt-2 text-sm text-amber-800">
                  {t("saved.fullNotice")}
                </p>
              )}
            </section>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <div
                role="group"
                aria-label={t("saved.title")}
                className="inline-flex rounded-lg bg-white p-0.5 shadow-[0_1px_3px_rgba(0,0,0,0.06)]"
              >
                {(["all", "saved", "palindromes"] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={filter === option}
                    onClick={() => setFilter(option)}
                    className={`cursor-pointer rounded-md px-3 py-2 text-sm font-medium transition max-md:min-h-11 ${
                      filter === option
                        ? "bg-violet-600 text-white"
                        : "text-gray-700 hover:bg-gray-100"
                    }`}
                  >
                    {option === "all"
                      ? t("saved.filterAll")
                      : option === "saved"
                        ? t("saved.filterSaved")
                        : t("saved.filterPalindromes")}
                  </button>
                ))}
              </div>
              <p className="text-sm text-gray-600">{count}</p>
            </div>

            <label className="mt-3 block">
              <span className="sr-only">{t("saved.search")}</span>
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t("saved.search")}
                className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm max-md:min-h-11"
              />
            </label>

            {documentsList.length === 0 ? (
              <p role="status" className="mt-6 text-sm text-gray-500">
                {view.index.documents.length === 0
                  ? t("saved.empty")
                  : needle !== ""
                    ? t("saved.emptySearch")
                    : filter === "saved"
                      ? t("saved.emptySaved")
                      : t("saved.emptyPalindromes")}
              </p>
            ) : (
              <ul className="mt-3 list-none space-y-2 p-0">
                {documentsList.map((meta) => (
                  <li
                    key={meta.id}
                    className="rounded-xl bg-white p-4 shadow-[0_1px_3px_rgba(0,0,0,0.06)]"
                  >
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
                          {meta.isPalindrome ? (
                            <span className="rounded-full bg-green-100 px-2 py-0.5 font-medium text-green-800">
                              {t("saved.palindromeBadge")}
                            </span>
                          ) : (
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-800">
                              {t("saved.draftBadge")}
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
                        aria-label={meta.starred ? t("saved.unstar") : t("saved.star")}
                        title={meta.starred ? t("saved.unstar") : t("saved.star")}
                        onClick={() => toggleStar(meta)}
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
                      {meta.textLength <= MAX_SHARE_TEXT && (
                        <button type="button" onClick={() => read(meta)} className={ACTION}>
                          {t("saved.read")}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => remove(meta.id)}
                        className="ml-auto inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 max-md:min-h-11"
                      >
                        <TrashIcon aria-hidden="true" className="h-4 w-4" />
                        {t("saved.delete")}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {removed && (
              <p
                role="status"
                className="mt-4 flex flex-wrap items-center gap-2 rounded-lg bg-gray-100 px-3 py-2 text-sm text-gray-700"
              >
                {t("saved.deleted")}
                <button type="button" onClick={undo} className={ACTION}>
                  {t("saved.undo")}
                </button>
              </p>
            )}
          </>
        )}
      </div>

      {importOpen && <ImportDialog onClose={() => setImportOpen(false)} onImport={importBackup} />}
    </ReaderMain>
  );
}
