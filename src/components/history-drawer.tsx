import { useId, useReducer } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";

import { useAppEnvironment } from "@/components/app-environment-context";
import { useI18n } from "@/hooks/use-i18n";
import { formatRelativeTime } from "@/lib/relative-time";
import { emptyVersions } from "@/lib/versions";

// The open document's timeline: an inline panel under the card, the same
// disclosure shape as the word finder, so it never collides with the fixed
// finder on desktop. Restore keeps the current text as a version first.
export default function HistoryDrawer({
  docId,
  open,
  onClose,
  currentText,
  onSaveVersion,
  onRestore,
}: {
  docId: string;
  open: boolean;
  onClose: () => void;
  currentText: string;
  onSaveVersion: () => void;
  onRestore: (text: string) => void;
}) {
  const { versions } = useAppEnvironment();
  const { lang, t } = useI18n();
  const headingId = useId();
  // the timeline is read on every render (a local storage read); the reducer
  // is what re-renders after a save or restore
  const [, bump] = useReducer((value: number) => value + 1, 0);
  const read = open ? versions.read(docId) : { state: emptyVersions(), corrupt: false };
  const entries = [...read.state.entries].reverse();

  if (!open) return null;

  return (
    <section
      id="history-panel"
      aria-labelledby={headingId}
      className="mt-3 rounded-xl bg-white p-4 shadow-[0_1px_3px_rgba(0,0,0,0.06)]"
    >
      <div className="flex items-start justify-between gap-3">
        <h2 id={headingId} className="text-base font-semibold text-gray-900">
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
          onClick={() => {
            onSaveVersion();
            bump();
          }}
          className="rounded-lg bg-violet-600 px-3 py-2 text-sm font-medium text-white hover:bg-violet-700 max-md:min-h-11"
        >
          {t("history.save")}
        </button>
      </div>

      {read.corrupt ? (
        <div className="mt-3 rounded-lg bg-amber-50 p-3">
          <p role="alert" className="text-sm text-amber-900">
            {t("history.corrupt")}
          </p>
          <button
            type="button"
            onClick={() => {
              versions.clear(docId);
              bump();
            }}
            className="mt-2 rounded-lg bg-amber-900 px-3 py-2 text-sm font-medium text-white hover:bg-amber-950 max-md:min-h-11"
          >
            {t("history.clear")}
          </button>
        </div>
      ) : entries.length === 0 ? (
        <p role="status" className="mt-4 text-sm text-gray-500">
          {t("history.empty")}
        </p>
      ) : (
        <ul className="mt-3 list-none space-y-2 p-0">
          {entries.map((entry) => (
            <li key={entry.id} className="rounded-lg bg-gray-50 p-3">
              <p className="line-clamp-3 whitespace-pre-wrap break-words text-sm text-gray-900">
                {entry.text}
              </p>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-gray-500">{formatRelativeTime(entry.at, lang)}</span>
                <button
                  type="button"
                  onClick={() => {
                    // keep what is on screen before loading the old version
                    if (currentText !== entry.text) onSaveVersion();
                    onRestore(entry.text);
                    bump();
                  }}
                  className="rounded-lg px-2 py-1.5 text-sm font-medium text-violet-700 hover:bg-gray-100 max-md:min-h-11"
                >
                  {t("history.restore")}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
