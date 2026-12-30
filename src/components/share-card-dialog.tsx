import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { MouseEvent, ReactNode } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { ArrowDownTrayIcon, ClipboardDocumentIcon } from "@heroicons/react/24/solid";

import { buttonClass, eyebrowClass, iconButtonClass } from "@/components/ui";
import { useI18n } from "@/hooks/use-i18n";
import { copyImage, imageClipboardOrNull } from "@/lib/clipboard";
import { interpolate } from "@/lib/i18n";
import { CARD_FORMATS, arcsFit, buildShareCard } from "@/lib/share-card";
import type { CardFormat, CardLook, MeasureText } from "@/lib/share-card";
import type { MessageKey } from "@/lib/i18n";
import {
  CARD_FILE_NAME,
  CARD_PALETTES,
  CARD_PALETTE_NAMES,
  cardFontReady,
  downloadBlob,
  loadCardFont,
  paintShareCard,
} from "@/lib/share-card-canvas";
import type { CardPalette } from "@/lib/share-card-canvas";
import { buildCardQr } from "@/lib/share-card-qr";
import { buildShareUrl } from "@/lib/share-link";

type CopyState = "idle" | "copied" | "failed";

const COPY_FEEDBACK_MS = 2200;

const LOOK_LABELS: Record<CardLook, MessageKey> = {
  fold: "share.lookFold",
  poster: "share.lookPoster",
  arcs: "share.lookArcs",
};

const optionClass = (selected: boolean): string =>
  `flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition max-md:min-h-11 ${
    selected ? "border-main bg-first-tint text-main" : "border-line text-main hover:bg-wash"
  }`;

const PALETTE_LABELS: Record<CardPalette, MessageKey> = {
  violet: "share.colorsViolet",
  blue: "share.colorsBlue",
  berry: "share.colorsBerry",
  forest: "share.colorsForest",
  black: "share.colorsBlack",
};

const FORMATS: readonly CardFormat[] = ["portrait", "landscape"];

// one question with a few short answers, as radio buttons
function ChoiceGroup<T extends string>({
  name,
  legend,
  options,
  value,
  onChange,
  children,
}: {
  name: string;
  legend: string;
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
  children: (option: T) => ReactNode;
}) {
  return (
    <fieldset>
      <legend className={`${eyebrowClass} text-muted`}>{legend}</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map((option) => (
          <label key={option} className={optionClass(value === option)}>
            <input
              type="radio"
              name={name}
              value={option}
              checked={value === option}
              onChange={() => onChange(option)}
              className="accent-main"
            />
            {children(option)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

// a small fold in the pair's two colors; the chosen one is ringed
function PaletteChoice({
  palette,
  label,
  selected,
  onSelect,
}: {
  palette: CardPalette;
  label: string;
  selected: boolean;
  onSelect: () => void;
}) {
  const { first, second } = CARD_PALETTES[palette];
  return (
    <label
      title={label}
      className="relative flex h-11 w-11 cursor-pointer items-center justify-center rounded-full has-focus-visible:outline-2 has-focus-visible:outline-second"
    >
      <input
        type="radio"
        name="share-card-colors"
        value={palette}
        checked={selected}
        onChange={onSelect}
        aria-label={label}
        className="absolute inset-0 cursor-pointer opacity-0"
      />
      <span
        aria-hidden="true"
        className={`h-8 w-8 rounded-full ring-offset-2 ${selected ? "ring-2 ring-main" : "ring-1 ring-line"}`}
        style={{ background: `linear-gradient(${first} 50%, ${second} 50%)` }}
      />
    </label>
  );
}

// getContext("2d") can throw as well as return null; either way the dialog
// falls into its failed state instead of crashing the render
const context2d = (canvas: HTMLCanvasElement): CanvasRenderingContext2D | null => {
  try {
    return canvas.getContext("2d");
  } catch {
    return null;
  }
};

// Measures with the font the painter draws with, so the line breaks and the
// letters cannot disagree. Null where there is no canvas to draw on either.
const createMeasure = (): MeasureText | null => {
  const ctx = context2d(document.createElement("canvas"));
  if (!ctx) return null;
  return (value, font) => {
    ctx.font = font;
    return ctx.measureText(value).width;
  };
};

const toPngBlob = (canvas: HTMLCanvasElement): Promise<Blob | null> => {
  if (typeof canvas.toBlob !== "function") return Promise.resolve(null);
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), "image/png"));
};

// The share-as-image dialog: a native modal <dialog> (top layer, focus trap,
// Escape and focus return for free) holding one canvas preview, a ratio
// toggle and the two ways out — download or copy. The image is painted as soon
// as its font is there, which it almost always is: the page uses it too.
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
  const [look, setLook] = useState<CardLook>("fold");
  const [palette, setPalette] = useState<CardPalette>("violet");
  const [qrEnabled, setQrEnabled] = useState(false);
  const [encodingFailed, setEncodingFailed] = useState(false);
  const [copyState, setCopyState] = useState<CopyState>("idle");
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // incremented by a new copy or a format change, so a slow write from the
  // previous image cannot rename the new one
  const copyTokenRef = useRef(0);
  const [fontReady, setFontReady] = useState(() => cardFontReady(text));
  const measure = useMemo(() => createMeasure(), []);
  const failed = measure === null || encodingFailed;
  const looks = useMemo<CardLook[]>(
    () =>
      fontReady && measure && arcsFit(text, format, measure)
        ? ["fold", "poster", "arcs"]
        : ["fold", "poster"],
    [fontReady, format, measure, text],
  );
  // a shape too narrow for Arcs shows the fold, and the choice comes back with
  // the other shape
  const shownLook = looks.includes(look) ? look : "fold";
  const canCopy = useMemo(() => imageClipboardOrNull() !== null, []);

  const model = useMemo(() => {
    if (!fontReady || !measure) return null;
    // QR codes are opt-in: encode only when the user asks for one
    const qr = qrEnabled
      ? buildCardQr(buildShareUrl(text, origin), CARD_FORMATS[format].qrBox)
      : null;
    return buildShareCard({ text, format, look: shownLook, qr, measure });
  }, [fontReady, format, measure, origin, qrEnabled, shownLook, text]);
  // too long to encode, or given up because the text needs its room
  const qrUnavailable = qrEnabled && model !== null && model.qr === null;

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

  useEffect(() => {
    if (fontReady) return undefined;
    let current = true;
    void loadCardFont(text).then(() => {
      if (current) setFontReady(true);
    });
    return () => {
      current = false;
    };
  }, [fontReady, text]);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const spec = CARD_FORMATS[format];
    canvas.width = spec.width;
    canvas.height = spec.height;
    const ctx = context2d(canvas);
    if (ctx && model) paintShareCard(ctx, model, palette);
  }, [format, model, palette]);

  // the "Image copied!" label lasts a beat; a later copy restarts the beat
  // instead of inheriting the first one's remaining time
  const markCopied = () => {
    setCopyState("copied");
    clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopyState("idle"), COPY_FEEDBACK_MS);
  };

  // a different image: what happened to the previous one no longer applies
  const resetResult = () => {
    setEncodingFailed(false);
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
      setEncodingFailed(true);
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
      className="m-auto w-[min(94vw,42rem)] max-w-none rounded-sheet bg-white p-0 text-main shadow-pop backdrop:bg-main/50"
    >
      <div className="flex max-h-[92dvh] flex-col">
        <header className="flex items-center gap-3 border-b border-line px-4 py-3">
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
            className="mx-auto block h-auto max-h-[50dvh] w-auto max-w-full rounded-xl shadow-[0_1px_3px_rgba(0,0,0,0.08),0_18px_40px_-18px_rgba(0,0,0,0.3)]"
          />

          <div className="mt-4 grid gap-x-6 gap-y-4 md:grid-cols-2">
            <ChoiceGroup
              name="share-card-look"
              legend={t("share.imageLook")}
              options={looks}
              value={shownLook}
              onChange={(value) => {
                resetResult();
                setLook(value);
              }}
            >
              {(value) => t(LOOK_LABELS[value])}
            </ChoiceGroup>

            <fieldset>
              <legend className={`${eyebrowClass} text-muted`}>{t("share.imageColors")}</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {CARD_PALETTE_NAMES.map((value) => (
                  <PaletteChoice
                    key={value}
                    palette={value}
                    label={t(PALETTE_LABELS[value])}
                    selected={palette === value}
                    onSelect={() => {
                      resetResult();
                      setPalette(value);
                    }}
                  />
                ))}
              </div>
            </fieldset>

            <ChoiceGroup
              name="share-card-ratio"
              legend={t("share.imageRatio")}
              options={FORMATS}
              value={format}
              onChange={(value) => {
                resetResult();
                setFormat(value);
              }}
            >
              {(value) => t(value === "portrait" ? "share.imagePortrait" : "share.imageLandscape")}
            </ChoiceGroup>

            <div className="md:self-end">
              <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-main max-md:min-h-11">
                <input
                  type="checkbox"
                  aria-describedby={qrHintId}
                  checked={qrEnabled}
                  onChange={(event) => {
                    resetResult();
                    setQrEnabled(event.target.checked);
                  }}
                  className="h-4 w-4 accent-main"
                />
                {t("share.qr")}
              </label>
              <p id={qrHintId} className="mt-0.5 pl-6 text-xs text-muted">
                {t("share.qrHint")}
              </p>
              {qrUnavailable && (
                <p role="status" className="mt-1 pl-6 text-xs text-amber-800">
                  {t("share.qrUnavailable")}
                </p>
              )}
            </div>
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

        <footer className="flex flex-wrap items-center gap-2 border-t border-line bg-wash px-4 py-3">
          <button
            type="button"
            onClick={download}
            disabled={failed || !fontReady}
            className={buttonClass()}
          >
            <ArrowDownTrayIcon aria-hidden="true" className="h-4 w-4" />
            {t("share.imageDownload")}
          </button>
          {canCopy && (
            <button
              type="button"
              onClick={copy}
              disabled={failed || !fontReady}
              className={buttonClass({ variant: "secondary" })}
            >
              <ClipboardDocumentIcon aria-hidden="true" className="h-4 w-4 text-muted" />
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
