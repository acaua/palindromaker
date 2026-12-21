import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { MouseEvent } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { ArrowDownTrayIcon, ClipboardDocumentIcon } from "@heroicons/react/24/solid";

import { buttonClass, eyebrowClass, iconButtonClass } from "@/components/ui";
import { useI18n } from "@/hooks/use-i18n";
import { copyImage, imageClipboardOrNull } from "@/lib/clipboard";
import { interpolate } from "@/lib/i18n";
import { CARD_LOOKS, CARD_FORMATS, buildShareCard } from "@/lib/share-card";
import type { CardFormat, CardLook } from "@/lib/share-card";
import type { MessageKey } from "@/lib/i18n";
import {
  CARD_FILE_NAME,
  downloadBlob,
  paintShareCard,
  resolveCardColors,
} from "@/lib/share-card-canvas";
import { buildCardQr } from "@/lib/share-card-qr";
import { buildShareUrl } from "@/lib/share-link";

type CopyState = "idle" | "copied" | "failed";

const COPY_FEEDBACK_MS = 2200;

const LOOK_LABELS: Record<CardLook, MessageKey> = {
  paper: "share.lookPaper",
  violet: "share.lookViolet",
  editorial: "share.lookEditorial",
  ink: "share.lookInk",
};

const optionClass = (selected: boolean): string =>
  `flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition max-md:min-h-11 ${
    selected
      ? "border-violet-600 bg-violet-50 text-violet-700"
      : "border-gray-200 text-gray-700 hover:bg-gray-50"
  }`;

// getContext("2d") can throw as well as return null; either way the dialog
// falls into its failed state instead of crashing the render
const context2d = (canvas: HTMLCanvasElement): CanvasRenderingContext2D | null => {
  try {
    return canvas.getContext("2d");
  } catch {
    return null;
  }
};

const toPngBlob = (canvas: HTMLCanvasElement): Promise<Blob | null> => {
  if (typeof canvas.toBlob !== "function") return Promise.resolve(null);
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), "image/png"));
};

// The share-as-image dialog: a native modal <dialog> (top layer, focus trap,
// Escape and focus return for free) holding one canvas preview, a ratio
// toggle and the two ways out — download or copy. The image is painted
// synchronously; only the PNG encoding is async.
export default function ShareCardDialog({
  text,
  origin,
  onClose,
}: {
  text: string;
  origin: string;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const titleId = useId();
  const qrHintId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [format, setFormat] = useState<CardFormat>("portrait");
  const [look, setLook] = useState<CardLook>("paper");
  const [qrEnabled, setQrEnabled] = useState(false);
  const [qrUnavailable, setQrUnavailable] = useState(false);
  const [failed, setFailed] = useState(false);
  const [copyState, setCopyState] = useState<CopyState>("idle");
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // incremented by a new copy or a format change, so a slow write from the
  // previous image cannot rename the new one
  const copyTokenRef = useRef(0);
  const colors = useMemo(() => resolveCardColors(), []);
  const canCopy = useMemo(() => imageClipboardOrNull() !== null, []);

  // The dialog opens itself once: StrictMode's double effect must not call
  // showModal twice (a second call on an open dialog throws).
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    headingRef.current?.focus();
  }, []);

  // Keep the page behind the modal from scrolling; the modal itself scrolls.
  useEffect(() => {
    const { body } = document;
    const previous = body.style.overflow;
    body.style.overflow = "hidden";
    return () => {
      body.style.overflow = previous;
    };
  }, []);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const spec = CARD_FORMATS[format];
    canvas.width = spec.width;
    canvas.height = spec.height;
    const ctx = context2d(canvas);
    if (!ctx) {
      setFailed(true);
      return;
    }
    // QR codes are opt-in: encode only when the user asks for one
    const qr = qrEnabled ? buildCardQr(buildShareUrl(text, origin), spec.qrBox) : null;
    setQrUnavailable(qrEnabled && qr === null);
    const model = buildShareCard({
      text,
      format,
      look,
      qr,
      // measure with the same context the painter draws with, so the line
      // breaks and the glyphs cannot disagree
      measure: (value, font) => {
        ctx.font = font;
        return ctx.measureText(value).width;
      },
    });
    setFailed(false);
    paintShareCard(ctx, model, colors);
  }, [colors, format, look, origin, qrEnabled, text]);

  // the "Image copied!" label lasts a beat; a later copy restarts the beat
  // instead of inheriting the first one's remaining time
  const markCopied = () => {
    setCopyState("copied");
    clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopyState("idle"), COPY_FEEDBACK_MS);
  };

  const resetCopy = () => {
    copyTokenRef.current += 1;
    setCopyState("idle");
    clearTimeout(copyTimerRef.current);
  };

  useEffect(() => () => clearTimeout(copyTimerRef.current), []);

  const close = () => dialogRef.current?.close();

  // The native modal's backdrop is drawn by ::backdrop; a click there targets
  // the dialog element itself, while clicks on the header, body or footer
  // target their children.
  const onDialogClick = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target === event.currentTarget) close();
  };

  const download = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const blob = await toPngBlob(canvas);
    if (!blob) {
      setFailed(true);
      return;
    }
    downloadBlob(blob, CARD_FILE_NAME);
  };

  const copy = async () => {
    clearTimeout(copyTimerRef.current);
    const token = ++copyTokenRef.current;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const blob = await toPngBlob(canvas);
    if (token !== copyTokenRef.current) return;
    if (!blob) {
      setCopyState("failed");
      return;
    }
    const ok = await copyImage(imageClipboardOrNull(), blob);
    if (token !== copyTokenRef.current) return;
    if (ok) markCopied();
    else setCopyState("failed");
  };

  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/click-events-have-key-events -- the backdrop is the modal's pointer dismiss; Escape is the keyboard path
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={onDialogClick}
      className="m-auto w-[min(94vw,42rem)] max-w-none rounded-2xl border border-gray-200 bg-white p-0 text-gray-900 shadow-2xl backdrop:bg-black/50"
    >
      <div className="flex max-h-[92dvh] flex-col">
        <header className="flex items-center gap-3 border-b border-gray-100 px-4 py-3">
          <h2
            id={titleId}
            ref={headingRef}
            tabIndex={-1}
            className="flex-1 text-base font-semibold outline-none"
          >
            {t("share.imageTitle")}
          </h2>
          <button
            type="button"
            onClick={close}
            aria-label={t("share.close")}
            title={t("share.close")}
            className={iconButtonClass}
          >
            <XMarkIcon aria-hidden="true" className="h-5 w-5" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          <canvas
            ref={canvasRef}
            role="img"
            aria-label={interpolate(t("share.imageAlt"), { text })}
            className="mx-auto block h-auto max-h-[50dvh] w-auto max-w-full rounded-lg shadow-[0_1px_3px_rgba(0,0,0,0.08),0_18px_40px_-18px_rgba(0,0,0,0.3)]"
          />

          <fieldset className="mt-4">
            <legend className={`${eyebrowClass} text-gray-500`}>{t("share.imageLook")}</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {CARD_LOOKS.map((value) => {
                const selected = look === value;
                return (
                  <label key={value} className={optionClass(selected)}>
                    <input
                      type="radio"
                      name="share-card-look"
                      value={value}
                      checked={selected}
                      onChange={() => {
                        resetCopy();
                        setLook(value);
                      }}
                      className="accent-violet-600"
                    />
                    {t(LOOK_LABELS[value])}
                  </label>
                );
              })}
            </div>
          </fieldset>

          <fieldset className="mt-4">
            <legend className={`${eyebrowClass} text-gray-500`}>{t("share.imageRatio")}</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {(["portrait", "landscape"] as const).map((value) => {
                const selected = format === value;
                return (
                  <label key={value} className={optionClass(selected)}>
                    <input
                      type="radio"
                      name="share-card-ratio"
                      value={value}
                      checked={selected}
                      onChange={() => {
                        resetCopy();
                        setFormat(value);
                      }}
                      className="accent-violet-600"
                    />
                    {value === "portrait" ? t("share.imagePortrait") : t("share.imageLandscape")}
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="mt-4">
            <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-gray-700 max-md:min-h-11">
              <input
                type="checkbox"
                aria-describedby={qrHintId}
                checked={qrEnabled}
                onChange={(event) => {
                  resetCopy();
                  setQrEnabled(event.target.checked);
                }}
                className="h-4 w-4 accent-violet-600"
              />
              {t("share.qr")}
            </label>
            <p id={qrHintId} className="mt-0.5 pl-6 text-xs text-gray-500">
              {t("share.qrHint")}
            </p>
            {qrUnavailable && (
              <p role="status" className="mt-1 pl-6 text-xs text-amber-700">
                {t("share.qrUnavailable")}
              </p>
            )}
          </div>

          {failed && (
            <p role="alert" className="mt-3 text-sm font-medium text-red-700">
              {t("share.imageFailed")}
            </p>
          )}
          {copyState === "failed" && (
            <p role="alert" className="mt-3 text-sm font-medium text-red-700">
              {t("share.imageCopyFailed")}
            </p>
          )}
        </div>

        <footer className="flex flex-wrap items-center gap-2 border-t border-gray-100 bg-gray-50/50 px-4 py-3">
          <button type="button" onClick={download} disabled={failed} className={buttonClass()}>
            <ArrowDownTrayIcon aria-hidden="true" className="h-4 w-4" />
            {t("share.imageDownload")}
          </button>
          {canCopy && (
            <button
              type="button"
              onClick={copy}
              disabled={failed}
              className={buttonClass({ variant: "secondary" })}
            >
              <ClipboardDocumentIcon aria-hidden="true" className="h-4 w-4 text-gray-500" />
              {copyState === "copied" ? t("share.imageCopied") : t("share.imageCopy")}
            </button>
          )}
          {copyState === "copied" && (
            <span role="status" className="sr-only">
              {t("share.imageCopied")}
            </span>
          )}
        </footer>
      </div>
    </dialog>
  );
}
