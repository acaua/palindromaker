import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";

import { useI18n } from "@/hooks/use-i18n";

// The import dialog: a native modal <dialog> (top layer, focus trap, Escape
// and focus return for free). A file is read into the same textarea the user
// can paste into, so phones without a convenient file picker have a path.
export default function ImportDialog({
  onClose,
  onImport,
}: {
  onClose: () => void;
  onImport: (
    text: string,
  ) => { ok: boolean; message: string } | Promise<{ ok: boolean; message: string }>;
}) {
  const { t } = useI18n();
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // StrictMode's double effect must not call showModal twice (a second call
  // on an open dialog throws).
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    headingRef.current?.focus();
  }, []);

  useEffect(() => {
    const { body } = document;
    const previous = body.style.overflow;
    body.style.overflow = "hidden";
    return () => {
      body.style.overflow = previous;
    };
  }, []);

  const readFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      setText(await file.text());
      setFileName(file.name);
      setError(null);
    } catch {
      setError(t("saved.importInvalid"));
    }
  };

  const close = () => {
    // close the native modal so the browser returns focus to the Import
    // trigger; the dialog's onClose event unmounts it through the parent
    dialogRef.current?.close();
  };

  const submit = () => {
    if (busy) return;
    setBusy(true);
    void Promise.resolve(onImport(text))
      .then((result) => {
        if (!result.ok) {
          setError(result.message);
          return;
        }
        close();
      })
      .finally(() => setBusy(false));
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      className="w-[min(36rem,calc(100vw-2rem))] rounded-xl bg-white p-5 text-gray-900 shadow-[0_20px_60px_-20px_rgba(0,0,0,0.4)] backdrop:bg-black/30"
    >
      <div className="flex items-start justify-between gap-3">
        <h2
          id={titleId}
          ref={headingRef}
          tabIndex={-1}
          className="text-lg font-semibold outline-none"
        >
          {t("saved.importTitle")}
        </h2>
        <button
          type="button"
          onClick={close}
          title={t("saved.importClose")}
          className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 max-md:min-h-11 max-md:min-w-11"
        >
          <XMarkIcon aria-hidden="true" className="h-5 w-5" />
          <span className="sr-only">{t("saved.importClose")}</span>
        </button>
      </div>

      <p className="mt-1 text-sm text-gray-600">{t("saved.importHint")}</p>

      <label className="mt-4 block text-sm font-medium text-gray-700">
        {t("saved.importFile")}
        <input
          type="file"
          accept=".json,application/json"
          onChange={(event) => void readFile(event.target.files?.[0])}
          className="mt-1 block w-full cursor-pointer rounded-lg border border-gray-200 p-2 text-sm max-md:min-h-11"
        />
      </label>
      {fileName && <p className="mt-1 truncate text-xs text-gray-500">{fileName}</p>}

      <label className="mt-4 block text-sm font-medium text-gray-700">
        {t("saved.importPaste")}
        <textarea
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setError(null);
          }}
          rows={6}
          className="mt-1 block w-full rounded-lg border border-gray-200 p-2 font-mono text-xs"
        />
      </label>

      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}

      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={close}
          className="cursor-pointer rounded-lg px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 max-md:min-h-11"
        >
          {t("saved.cancel")}
        </button>
        <button
          type="button"
          disabled={busy || text.trim() === ""}
          onClick={submit}
          className={`rounded-lg px-3 py-2 text-sm font-medium text-white max-md:min-h-11 ${
            busy || text.trim() === ""
              ? "cursor-not-allowed bg-violet-300"
              : "cursor-pointer bg-violet-600 hover:bg-violet-700"
          }`}
        >
          {t("saved.importButton")}
        </button>
      </div>
    </dialog>
  );
}
