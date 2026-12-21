import { useEffect, useId, useRef, useState } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";

import { useAppEnvironment } from "@/components/app-environment-context";
import { buttonClass, cardClass, iconButtonClass } from "@/components/ui";
import { useI18n } from "@/hooks/use-i18n";
import type { ReplaceOutcome } from "@/lib/document-session";
import { formatRelativeTime } from "@/lib/relative-time";
import { textChange, truncateChange } from "@/lib/version-diff";
import { versionsBytes } from "@/lib/versions";
import type { AppendOutcome, VersionsRead } from "@/lib/versions";

// The open document's timeline: an inline panel under the card, the same
// disclosure shape as the word finder, so it never collides with the fixed
// finder on desktop. Restore keeps the current text as a version first — and
// refuses to restore when that snapshot could not be written, because the
// current reading would otherwise be replaced with no copy. The timeline is in
// IndexedDB, so it is read when the panel opens and after every explicit
// save/restore/clear; `revision` catches an automatic capture too.
export default function HistoryDrawer({
  docId,
  open,
  onClose,
  currentText,
  onSaveVersion,
  onRestore,
  revision = 0,
}: {
  docId: string;
  open: boolean;
  onClose: () => void;
  currentText: string;
  onSaveVersion: () => Promise<AppendOutcome>;
  onRestore: (text: string) => Promise<ReplaceOutcome> | ReplaceOutcome;
  revision?: number;
}) {
  const { versions, documents } = useAppEnvironment();
  const { lang, t } = useI18n();
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const clearTriggerRef = useRef<HTMLButtonElement>(null);
  const clearConfirmRef = useRef<HTMLButtonElement>(null);
  const resetTriggerRef = useRef<HTMLButtonElement>(null);
  const resetConfirmRef = useRef<HTMLButtonElement>(null);
  const wasConfirmClearRef = useRef(false);
  const wasConfirmResetRef = useRef(false);
  const [loaded, setLoaded] = useState<{ key: string; read: VersionsRead } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmResetAll, setConfirmResetAll] = useState(false);
  const [problem, setProblem] = useState<"restore" | "save" | "pin" | "pinBudget" | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const readKey = `${docId}|${revision}|${reloadKey}`;

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void versions.read(docId).then((result) => {
      if (!cancelled) setLoaded({ key: readKey, read: result });
    });
    return () => {
      cancelled = true;
    };
  }, [open, docId, versions, readKey]);

  useEffect(() => {
    if (!open) return;
    sectionRef.current?.scrollIntoView?.({ block: "nearest" });
    headingRef.current?.focus();
  }, [open]);

  // Replacing the trigger with a confirm step unmounts the focused control;
  // move focus to the action, and back to the trigger when the step closes.
  useEffect(() => {
    if (confirmClear) clearConfirmRef.current?.focus();
    else if (wasConfirmClearRef.current) clearTriggerRef.current?.focus();
    wasConfirmClearRef.current = confirmClear;
  }, [confirmClear]);

  useEffect(() => {
    if (confirmResetAll) resetConfirmRef.current?.focus();
    else if (wasConfirmResetRef.current) resetTriggerRef.current?.focus();
    wasConfirmResetRef.current = confirmResetAll;
  }, [confirmResetAll]);

  if (!open) return null;

  // a different document/revision is loading; the previous timeline is only
  // shown while the same key is being refreshed
  const read = loaded?.key === readKey ? loaded.read : null;
  const timeline = read ? read.state.entries : [];
  const rows = timeline
    .map((entry, index) => ({ entry, newer: timeline[index + 1]?.text ?? currentText }))
    .reverse();
  const hasUnpinned = rows.some(({ entry }) => !entry.pinned);

  const refreshMeta = async () => {
    const next = await versions.read(docId);
    documents.updateVersionMeta(docId, {
      count: next.state.entries.length,
      bytes: versionsBytes(next.state),
    });
  };

  const save = () => {
    void (async () => {
      const outcome = await onSaveVersion();
      setProblem(outcome === "failed" || outcome === "too_long" ? "save" : null);
      setReloadKey((value) => value + 1);
    })();
  };

  const restore = (text: string) => {
    void (async () => {
      // the session keeps the current reading as a version first and refuses
      // when that copy cannot be kept
      const outcome = await onRestore(text);
      if (outcome === "failed" || outcome === "too_long") {
        setProblem("restore");
        return;
      }
      setProblem(null);
      setReloadKey((value) => value + 1);
    })();
  };

  const togglePin = (entryId: string, next: boolean) => {
    if (busyId) return;
    setBusyId(entryId);
    void (async () => {
      const result = await versions.pin(docId, entryId, next);
      setBusyId(null);
      if (!result.ok) {
        setProblem("pin");
        return;
      }
      if (next && !result.pinned) {
        setProblem("pinBudget");
      } else {
        setProblem(null);
      }
      documents.updateVersionMeta(docId, { count: result.count, bytes: result.bytes });
      setReloadKey((value) => value + 1);
    })();
  };

  const clearUnpinned = () => {
    void (async () => {
      if (await versions.clearUnpinned(docId)) {
        await refreshMeta();
        setReloadKey((value) => value + 1);
        // the trigger can disappear with the cleared rows; keep focus in the
        // panel instead of dropping it to the body
        headingRef.current?.focus();
      }
      setConfirmClear(false);
    })();
  };

  const resetAll = () => {
    void (async () => {
      if (await versions.clear(docId)) {
        await refreshMeta();
        setReloadKey((value) => value + 1);
        headingRef.current?.focus();
      }
      setConfirmResetAll(false);
    })();
  };

  return (
    <section
      ref={sectionRef}
      id="history-panel"
      aria-labelledby={headingId}
      className={`mt-3 p-4 ${cardClass}`}
    >
      <div className="flex items-start justify-between gap-3">
        <h2
          id={headingId}
          ref={headingRef}
          tabIndex={-1}
          className="text-base font-semibold text-gray-900 outline-none"
        >
          {t("history.title")}
        </h2>
        <button
          type="button"
          onClick={onClose}
          title={t("history.close")}
          className={iconButtonClass}
        >
          <XMarkIcon aria-hidden="true" className="h-5 w-5" />
          <span className="sr-only">{t("history.close")}</span>
        </button>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-gray-600">{t("history.hint")}</p>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={save} className={buttonClass()}>
            {t("history.save")}
          </button>
          {read && !read.corrupt && hasUnpinned && (
            <button
              ref={clearTriggerRef}
              type="button"
              onClick={() => setConfirmClear(true)}
              className={buttonClass({ variant: "link", size: "sm" })}
            >
              {t("history.clear")}
            </button>
          )}
        </div>
      </div>

      {confirmClear && (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 p-2">
          <p className="text-sm text-amber-900">{t("history.clearConfirm")}</p>
          <button
            ref={clearConfirmRef}
            type="button"
            onClick={clearUnpinned}
            className="rounded-lg bg-amber-900 px-3 py-2 text-sm font-medium text-white hover:bg-amber-950 max-md:min-h-11"
          >
            {t("history.clearConfirmAction")}
          </button>
          <button
            type="button"
            onClick={() => setConfirmClear(false)}
            className={buttonClass({ variant: "link", size: "sm" })}
          >
            {t("saved.cancel")}
          </button>
        </div>
      )}

      {problem && (
        <p role="alert" className="mt-2 text-sm text-amber-900">
          {problem === "restore"
            ? t("history.restoreFailed")
            : problem === "pin"
              ? t("history.pinFailed")
              : problem === "pinBudget"
                ? t("history.pinBudget")
                : t("history.saveFailed")}
        </p>
      )}

      {read === null ? (
        <p role="status" className="mt-4 text-sm text-gray-500">
          {t("history.loading")}
        </p>
      ) : read.corrupt ? (
        <div className="mt-3 rounded-lg bg-amber-50 p-3">
          <p role="alert" className="text-sm text-amber-900">
            {t("history.corrupt")}
          </p>
          {confirmResetAll ? (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <p className="text-sm text-amber-900">{t("history.resetAllConfirm")}</p>
              <button
                ref={resetConfirmRef}
                type="button"
                onClick={resetAll}
                className="rounded-lg bg-amber-900 px-3 py-2 text-sm font-medium text-white hover:bg-amber-950 max-md:min-h-11"
              >
                {t("history.resetAllAction")}
              </button>
              <button
                type="button"
                onClick={() => setConfirmResetAll(false)}
                className={buttonClass({ variant: "link", size: "sm" })}
              >
                {t("saved.cancel")}
              </button>
            </div>
          ) : (
            <button
              ref={resetTriggerRef}
              type="button"
              onClick={() => setConfirmResetAll(true)}
              className="mt-2 rounded-lg bg-amber-900 px-3 py-2 text-sm font-medium text-white hover:bg-amber-950 max-md:min-h-11"
            >
              {t("history.resetAll")}
            </button>
          )}
        </div>
      ) : rows.length === 0 ? (
        <p role="status" className="mt-4 text-sm text-gray-500">
          {t("history.empty")}
        </p>
      ) : (
        <ul className="mt-3 list-none space-y-2 p-0">
          {rows.map(({ entry, newer }) => {
            const change = textChange(entry.text, newer);
            return (
              <li key={entry.id} className="rounded-lg bg-gray-50 p-3">
                <p className="line-clamp-3 whitespace-pre-wrap break-words text-sm text-gray-900">
                  {entry.text}
                </p>
                {(change.removed !== "" || change.added !== "") && (
                  <p className="mt-1 flex flex-wrap gap-x-2 whitespace-pre-wrap break-words text-xs">
                    {change.removed !== "" && (
                      <span className="text-red-700">− {truncateChange(change.removed)}</span>
                    )}
                    {change.added !== "" && (
                      <span className="text-green-700">+ {truncateChange(change.added)}</span>
                    )}
                  </p>
                )}
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="flex flex-wrap items-center gap-2 text-xs text-gray-500">
                    {formatRelativeTime(entry.at, lang)}
                    {entry.pinned && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-900">
                        {t("history.kept")}
                      </span>
                    )}
                  </span>
                  <span className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busyId === entry.id}
                      onClick={() => togglePin(entry.id, !entry.pinned)}
                      className={buttonClass({ variant: "link", size: "sm" })}
                    >
                      {entry.pinned ? t("history.unkeep") : t("history.keep")}
                    </button>
                    <button
                      type="button"
                      onClick={() => restore(entry.text)}
                      className={buttonClass({ variant: "link", size: "sm" })}
                    >
                      {t("history.restore")}
                    </button>
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
