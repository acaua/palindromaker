import { CENTER_BACKGROUND, MIRROR_BACKGROUND, PIVOT_BACKGROUND } from "@/lib/letter-palette";
import { cardFont } from "@/lib/share-card";
import type { ShareCardModel } from "@/lib/share-card";

// The card's paint. The layout (wrapping, fitting, highlight spans) is in
// share-card.ts; this module only turns a model into pixels and is the only
// place that touches a canvas.
export interface CardColors {
  center: string;
  pivot: string;
  mirror: string;
}

// Tailwind 4 resolves the palette to OKLCH; these fallbacks only matter when
// the document cannot answer getComputedStyle (tests, a detached document).
export const FALLBACK_CARD_COLORS: CardColors = {
  center: "oklch(88.2% 0.059 254.128)",
  pivot: "oklch(90.2% 0.063 306.703)",
  mirror: "oklch(71.4% 0.203 305.504)",
};

export const CARD_PAPER = "#faf7f2";
export const CARD_INK = "#111827";
export const CARD_MUTED = "#4b5563";
export const CARD_QR_INK = "#000000";
export const CARD_QR_PAPER = "#ffffff";

export const CARD_FILE_NAME = "palindromaker.png";

const PROBE_CLASSES: Array<[keyof CardColors, string]> = [
  ["center", CENTER_BACKGROUND],
  ["pivot", PIVOT_BACKGROUND],
  ["mirror", MIRROR_BACKGROUND],
];

const usableColor = (value: string): boolean =>
  value !== "" && value !== "transparent" && value !== "rgba(0, 0, 0, 0)";

// Read the app's actual highlight colors, so the canvas cannot drift from the
// classes the editor and reader paint with. The swatches are mounted
// off-screen, measured and removed in one synchronous pass.
export const resolveCardColors = (doc?: Document): CardColors => {
  const documentRef = doc ?? (typeof document === "undefined" ? undefined : document);
  const colors: CardColors = { ...FALLBACK_CARD_COLORS };
  if (!documentRef) return colors;

  const root = documentRef.body ?? documentRef.documentElement;
  if (!root) return colors;

  const host = documentRef.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText = "position:absolute;left:-9999px;top:0;width:0;height:0;overflow:hidden";
  const probes = PROBE_CLASSES.map(([key, className]) => {
    const probe = documentRef.createElement("span");
    probe.className = className;
    host.append(probe);
    return [key, probe] as const;
  });
  root.append(host);

  try {
    const view = documentRef.defaultView;
    if (view) {
      for (const [key, probe] of probes) {
        const value = view.getComputedStyle(probe).backgroundColor;
        if (usableColor(value)) colors[key] = value;
      }
    }
  } finally {
    host.remove();
  }

  return colors;
};

// the slice of the 2D context the painter uses, so tests can pass a recorder
export type CardContext = Pick<
  CanvasRenderingContext2D,
  "fillStyle" | "font" | "textAlign" | "textBaseline" | "fillRect" | "fillText"
>;

export const paintShareCard = (
  ctx: CardContext,
  model: ShareCardModel,
  colors: CardColors,
): void => {
  ctx.fillStyle = CARD_PAPER;
  ctx.fillRect(0, 0, model.width, model.height);

  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.font = cardFont(model.fontSize);

  // highlights first, so the glyphs sit on top of their blocks; the box is
  // baseline-relative so it hugs the glyphs at every font size
  for (const line of model.lines) {
    const top = line.baseline - model.fontSize * 0.8;
    const height = model.fontSize;
    for (const run of line.runs) {
      if (!run.fill) continue;
      ctx.fillStyle = colors[run.fill];
      ctx.fillRect(run.x, top, run.width, height);
    }
  }

  ctx.fillStyle = CARD_INK;
  ctx.font = cardFont(model.fontSize);
  for (const line of model.lines) {
    for (const run of line.runs) {
      if (run.text !== "") ctx.fillText(run.text, run.x, line.baseline);
    }
  }

  if (model.qr) {
    const { x, y, box, matrix } = model.qr;
    // the matrix includes its quiet-zone border, so a white plate under it
    // keeps the paper from tinting the light modules
    ctx.fillStyle = CARD_QR_PAPER;
    ctx.fillRect(x, y, box, box);
    const modules = matrix.length;
    if (modules > 0) {
      const module = box / modules;
      ctx.fillStyle = CARD_QR_INK;
      for (let row = 0; row < modules; row++) {
        for (let column = 0; column < matrix[row].length; column++) {
          if (!matrix[row][column]) continue;
          // a hair of overlap keeps subpixel module gaps from showing
          ctx.fillRect(x + column * module, y + row * module, module + 0.5, module + 0.5);
        }
      }
    }
  }

  ctx.fillStyle = CARD_MUTED;
  ctx.font = `600 ${model.wordmark.fontSize}px ui-sans-serif, system-ui, sans-serif`;
  ctx.fillText(model.wordmark.text, model.wordmark.x, model.wordmark.baseline);
};

// the anchor-download every browser understands; the caller has already
// turned the canvas into a PNG
export const downloadBlob = (blob: Blob, filename: string = CARD_FILE_NAME): void => {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};
