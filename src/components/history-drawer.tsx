import { useEffect, useId, useRef, useState } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";

import { useAppEnvironment } from "@/components/app-environment-context";
import { useI18n } from "@/hooks/use-i18n";
import { formatRelativeTime } from "@/lib/relative-time";
import { textChange, truncateChange } from "@/lib/version-diff";
import type { VersionsRead } from "@/lib/versions";

// The open document's timeline: an inline panel under the card, the same
// disclosure shape as the word finder, so it never collides with the fixed
// finder on desktop. Restore keeps the current text as a version first. The
// timeline is in IndexedDB, so it is read when the panel opens and after every
// explicit save/restore; `revision` catches an automatic capture too.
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
  onSaveVersion: () => Promise<boolean>;
  onRestore: (text: string) => void;
  revision?: number;
}) {
  const { versions } = useAppEnvironment();
  const { lang, t } = useI18n();
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const [loaded, setLoaded] = useState<{ key: string; read: VersionsRead } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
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

  if (!open) return null;

  // a different document/revision is loading; the previous timeline is only
  // shown while the same key is being refreshed
  const read = loaded?.key === readKey ? loaded.read : null;
  const timeline = read ? read.state.entries : [];
  const rows = timeline
    .map((entry, index) => ({ entry, newer: timeline[index + 1]?.text ?? currentText }))
    .reverse();

  const save = () => {
    void onSaveVersion().then(() => setReloadKey((value) => value + 1));
  };

  const restore = (text: string) => {
    void (async () => {
      if (currentText !== text) await onSaveVersion();
      onRestore(text);
      setReloadKey((value) => value + 1);
    })();
  };

  return (
    <section
      ref={sectionRef}
      id="history-panel"
      aria-labelledby={headingId}
      className="mt-3 rounded-xl bg-white p-4 shadow-[0_1px_3px_rgba(0,0,0,0.06)]"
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
          className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 max-md:min-h-11 max-md:min-w-11"
        >
          <XMarkIcon aria-hidden="true" className="h-5 w-5" />
          <span className="sr-only">{t("history.close")}</span>
        </button>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-gray-600">{t("history.hint")}</p>
        <button
          type="button"
          onClick={save}
          className="rounded-lg bg-violet-600 px-3 py-2 text-sm font-medium text-white hover:bg-violet-700 max-md:min-h-11"
        >
          {t("history.save")}
        </button>
      </div>

      {read === null ? (
        <p role="status" className="mt-4 text-sm text-gray-500">
          {t("history.loading")}
        </p>
      ) : read.corrupt ? (
        <div className="mt-3 rounded-lg bg-amber-50 p-3">
          <p role="alert" className="text-sm text-amber-900">
            {t("history.corrupt")}
          </p>
          <button
            type="button"
            onClick={() => {
              void versions.clear(docId).then(() => setReloadKey((value) => value + 1));
            }}
            className="mt-2 rounded-lg bg-amber-900 px-3 py-2 text-sm font-medium text-white hover:bg-amber-950 max-md:min-h-11"
          >
            {t("history.clear")}
          </button>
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
                  <span className="text-xs text-gray-500">
                    {formatRelativeTime(entry.at, lang)}
                  </span>
                  <button
                    type="button"
                    onClick={() => restore(entry.text)}
                    className="rounded-lg px-2 py-1.5 text-sm font-medium text-violet-700 hover:bg-gray-100 max-md:min-h-11"
                  >
                    {t("history.restore")}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
