import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";

import { buttonClass, fieldClass, fieldClassXs, iconButtonClass } from "@/components/ui";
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
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(36rem,calc(100vw-2rem))] max-w-none overflow-y-auto rounded-xl bg-white p-5 text-gray-900 shadow-[0_20px_60px_-20px_rgba(0,0,0,0.4)] backdrop:bg-black/30"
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
          className={iconButtonClass}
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
          className={`${fieldClass} mt-1 block w-full cursor-pointer`}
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
          className={`${fieldClassXs} mt-1 block w-full font-mono`}
        />
      </label>

      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}

      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <button type="button" onClick={close} className={buttonClass({ variant: "ghost" })}>
          {t("saved.cancel")}
        </button>
        <button
          type="button"
          disabled={busy || text.trim() === ""}
          onClick={submit}
          className={buttonClass()}
        >
          {t("saved.importButton")}
        </button>
      </div>
    </dialog>
  );
}
