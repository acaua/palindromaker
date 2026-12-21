import { CENTER_BACKGROUND, MIRROR_BACKGROUND, PIVOT_BACKGROUND } from "@/lib/letter-palette";
import { CARD_LOOK_STYLES, cardFont, cardSpecFor } from "@/lib/share-card";
import type { CardLook, CardLookStyle, ShareCardModel } from "@/lib/share-card";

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

export interface CardLookPalette {
  background: string;
  ink: string;
  muted: string;
  wordmark: string;
  fills: CardColors;
  qrPaper: string;
  qrInk: string;
}

// Each look owns its full colour story. Paper reuses the app's own highlight
// colours when a document is available, so the card stays in step with the
// editor; the experimental looks carry explicit palettes.
export const CARD_LOOK_PALETTES: Record<CardLook, CardLookPalette> = {
  paper: {
    background: CARD_PAPER,
    ink: CARD_INK,
    muted: CARD_MUTED,
    wordmark: CARD_MUTED,
    fills: FALLBACK_CARD_COLORS,
    qrPaper: CARD_QR_PAPER,
    qrInk: CARD_QR_INK,
  },
  violet: {
    background: "#3b1d8f",
    ink: "#ffffff",
    muted: "rgba(255,255,255,0.78)",
    wordmark: "rgba(255,255,255,0.9)",
    fills: { center: "#fbbf24", pivot: "#22d3ee", mirror: "#f472b6" },
    qrPaper: CARD_QR_PAPER,
    qrInk: CARD_QR_INK,
  },
  editorial: {
    background: "#f4efe4",
    ink: "#1c1917",
    muted: "#57534e",
    wordmark: "#44403c",
    fills: { center: "#60a5fa", pivot: "#a78bfa", mirror: "#f472b6" },
    qrPaper: CARD_QR_PAPER,
    qrInk: CARD_QR_INK,
  },
  ink: {
    background: "#0b1120",
    ink: "#f8fafc",
    muted: "#94a3b8",
    wordmark: "#cbd5e1",
    fills: { center: "#38bdf8", pivot: "#a78bfa", mirror: "#fb7185" },
    qrPaper: CARD_QR_PAPER,
    qrInk: CARD_QR_INK,
  },
};

const paletteFor = (model: ShareCardModel, colors: CardColors): CardLookPalette =>
  model.look === "paper"
    ? { ...CARD_LOOK_PALETTES.paper, fills: colors }
    : CARD_LOOK_PALETTES[model.look];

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

const paintBackground = (
  ctx: CardContext,
  model: ShareCardModel,
  palette: CardLookPalette,
  style: CardLookStyle,
): void => {
  ctx.fillStyle = palette.background;
  ctx.fillRect(0, 0, model.width, model.height);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";

  if (model.look === "violet") {
    // a huge translucent mirror mark anchors the saturated background
    ctx.fillStyle = "rgba(255,255,255,0.10)";
    ctx.font = `700 ${cardFont(Math.round(model.height * 0.36), "sans")}`;
    ctx.fillText("↔", Math.round(model.width * 0.06), Math.round(model.height * 0.29));
  } else if (model.look === "editorial") {
    const spec = cardSpecFor(model.format, model.look);
    ctx.fillStyle = palette.ink;
    ctx.fillRect(spec.padX, Math.round(spec.padY * 0.35), 56, 4);
  } else if (model.look === "ink") {
    const inset = 26;
    const thickness = 2;
    ctx.fillStyle = "rgba(255,255,255,0.10)";
    ctx.fillRect(inset, inset, model.width - inset * 2, thickness);
    ctx.fillRect(inset, model.height - inset - thickness, model.width - inset * 2, thickness);
    ctx.fillRect(inset, inset, thickness, model.height - inset * 2);
    ctx.fillRect(model.width - inset - thickness, inset, thickness, model.height - inset * 2);
  }

  ctx.font = cardFont(model.fontSize, style.font);
};

const paintHighlight = (
  ctx: CardContext,
  model: ShareCardModel,
  palette: CardLookPalette,
  style: CardLookStyle,
): void => {
  for (const line of model.lines) {
    for (const run of line.runs) {
      if (!run.fill) continue;
      ctx.fillStyle = palette.fills[run.fill];
      if (style.highlight === "block") {
        // baseline-relative box hugging the glyphs at every font size
        const top = line.baseline - model.fontSize * 0.8;
        ctx.fillRect(run.x, top, run.width, model.fontSize);
      } else if (style.highlight === "marker") {
        // a highlighter stroke below the baseline keeps the glyphs clear
        const thickness = Math.max(4, Math.round(model.fontSize * 0.24));
        ctx.fillRect(
          run.x,
          line.baseline + Math.round(model.fontSize * 0.12),
          run.width,
          thickness,
        );
      } else {
        // outlined brackets: four thin bars frame the highlighted span
        const top = line.baseline - model.fontSize * 0.82;
        const height = model.fontSize * 0.98;
        const thickness = Math.max(2, Math.round(model.fontSize * 0.045));
        ctx.fillRect(run.x, top, run.width, thickness);
        ctx.fillRect(run.x, top + height - thickness, run.width, thickness);
        ctx.fillRect(run.x, top, thickness, height);
        ctx.fillRect(run.x + run.width - thickness, top, thickness, height);
      }
    }
  }
};

export const paintShareCard = (
  ctx: CardContext,
  model: ShareCardModel,
  colors: CardColors = FALLBACK_CARD_COLORS,
): void => {
  const palette = paletteFor(model, colors);
  const style = CARD_LOOK_STYLES[model.look];

  paintBackground(ctx, model, palette, style);
  paintHighlight(ctx, model, palette, style);

  ctx.fillStyle = palette.ink;
  ctx.font = cardFont(model.fontSize, style.font);
  for (const line of model.lines) {
    for (const run of line.runs) {
      if (run.text !== "") ctx.fillText(run.text, run.x, line.baseline);
    }
  }

  if (model.qr) {
    const { x, y, box, matrix } = model.qr;
    // the matrix includes its quiet-zone border, so a white plate under it
    // keeps the paper from tinting the light modules
    ctx.fillStyle = palette.qrPaper;
    ctx.fillRect(x, y, box, box);
    const modules = matrix.length;
    if (modules > 0) {
      const module = box / modules;
      ctx.fillStyle = palette.qrInk;
      for (let row = 0; row < modules; row++) {
        for (let column = 0; column < matrix[row].length; column++) {
          if (!matrix[row][column]) continue;
          // a hair of overlap keeps subpixel module gaps from showing
          ctx.fillRect(x + column * module, y + row * module, module + 0.5, module + 0.5);
        }
      }
    }
  }

  ctx.fillStyle = palette.wordmark;
  ctx.font = `600 ${cardFont(model.wordmark.fontSize, style.wordmarkFont)}`;
  ctx.fillText(model.wordmark.text, model.wordmark.x, model.wordmark.baseline);
};

// the anchor-download every browser understands; the caller has already
// turned the canvas into a PNG
export { downloadBlob } from "@/lib/download";
