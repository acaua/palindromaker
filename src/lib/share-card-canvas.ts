import {
  CARD_BLOCK_ABOVE,
  CARD_BLOCK_BELOW,
  CARD_FONT_NAME,
  CARD_FONT_WEIGHT,
  CARD_WORDMARK_WEIGHT,
  cardFont,
} from "@/lib/share-card";
import type { CardLine, CardLook, CardQr, CardRun, ShareCardModel } from "@/lib/share-card";

// The card's paint. The layout (wrapping, fitting, the fold) is in
// share-card.ts; this module only turns a model into pixels and is the only
// place that touches a canvas.

export const CARD_FILE_NAME = "palindromaker.png";

export const CARD_WHITE = "#ffffff";

// The colors of a card, one ink for each half. Every look writes white on both
// inks or both inks on white or the page, so a pair must keep its contrast in
// all of them, and the first ink also draws the QR code; that is why the pairs
// are ready-made. share-card-canvas.test.ts measures them.
export interface CardColors {
  first: string;
  second: string;
  // the background of Arcs
  page: string;
}

export const CARD_PALETTES = {
  // the app's own, as globals.css names them: a canvas cannot read a CSS
  // variable, and the test keeps the two in step
  violet: { first: "#4c1d95", second: "#0b6e5f", page: "#e3efec" },
  blue: { first: "#16377a", second: "#b0420c", page: "#e9eff8" },
  berry: { first: "#7d0f3e", second: "#1d5a8c", page: "#f8eaef" },
  forest: { first: "#14492f", second: "#ad2f6b", page: "#e8f1ea" },
  black: { first: "#17181d", second: "#5b606c", page: "#eeeef1" },
} as const satisfies Record<string, CardColors>;

export type CardPalette = keyof typeof CARD_PALETTES;
export const CARD_PALETTE_NAMES = Object.keys(CARD_PALETTES) as CardPalette[];

const backgroundOf = (look: CardLook, colors: CardColors): string =>
  ({ fold: colors.first, poster: CARD_WHITE, arcs: colors.page })[look];

// the slice of the 2D context the painter uses, so tests can pass a recorder
export type CardContext = Pick<
  CanvasRenderingContext2D,
  | "fillStyle"
  | "strokeStyle"
  | "lineWidth"
  | "font"
  | "textAlign"
  | "textBaseline"
  | "fillRect"
  | "fillText"
  | "beginPath"
  | "roundRect"
  | "ellipse"
  | "fill"
  | "stroke"
>;

// On the fold every letter is white and the blocks are white with the letter
// in its ink. Two center letters on the fold itself share the first ink: they
// are over both colors at once.
const runColors = (
  model: ShareCardModel,
  line: CardLine,
  run: CardRun,
  colors: CardColors,
): { text: string; block: string } => {
  const ink = colors[run.ink];
  if (model.look !== "fold") return { text: run.center ? CARD_WHITE : ink, block: ink };
  const onFold = model.foldLine !== null && model.lines[model.foldLine] === line;
  const blockInk = onFold ? colors.first : ink;
  return { text: run.center ? blockInk : CARD_WHITE, block: CARD_WHITE };
};

const paintText = (ctx: CardContext, model: ShareCardModel, colors: CardColors): void => {
  for (const line of model.lines) {
    for (const run of line.runs) {
      if (!run.center) continue;
      ctx.fillStyle = runColors(model, line, run, colors).block;
      ctx.beginPath();
      ctx.roundRect(
        run.x,
        line.baseline - line.fontSize * CARD_BLOCK_ABOVE,
        run.width,
        line.fontSize * (CARD_BLOCK_ABOVE + CARD_BLOCK_BELOW),
        line.fontSize * 0.05,
      );
      ctx.fill();
    }
  }
  for (const line of model.lines) {
    ctx.font = cardFont(line.fontSize);
    for (const run of line.runs) {
      ctx.fillStyle = runColors(model, line, run, colors).text;
      ctx.fillText(run.text, run.x, line.baseline);
    }
  }
};

const paintQr = (ctx: CardContext, { x, y, box, matrix }: CardQr, ink: string): void => {
  ctx.fillStyle = CARD_WHITE;
  ctx.fillRect(x, y, box, box);
  const module = box / matrix.length;
  ctx.fillStyle = ink;
  for (const [row, cells] of matrix.entries()) {
    for (const [column, dark] of cells.entries()) {
      // a hair of overlap keeps subpixel module gaps from showing
      if (dark) ctx.fillRect(x + column * module, y + row * module, module + 0.5, module + 0.5);
    }
  }
};

export const paintShareCard = (
  ctx: CardContext,
  model: ShareCardModel,
  palette: CardPalette,
): void => {
  const colors: CardColors = CARD_PALETTES[palette];
  ctx.fillStyle = backgroundOf(model.look, colors);
  ctx.fillRect(0, 0, model.width, model.height);
  if (model.fold !== null) {
    ctx.fillStyle = colors.second;
    ctx.fillRect(0, model.fold, model.width, model.height - model.fold);
  }

  ctx.strokeStyle = colors.second;
  ctx.lineWidth = Math.max(3, model.fontSize * 0.045);
  for (const { x, y, radiusX, radiusY } of model.arcs) {
    ctx.beginPath();
    ctx.ellipse(x, y, radiusX, radiusY, 0, 0, Math.PI);
    ctx.stroke();
  }

  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  paintText(ctx, model, colors);
  if (model.qr) paintQr(ctx, model.qr, colors.first);

  const { wordmark } = model;
  ctx.fillStyle = model.look === "fold" ? CARD_WHITE : colors.first;
  ctx.font = cardFont(wordmark.fontSize, CARD_WORDMARK_WEIGHT);
  ctx.textAlign = wordmark.align;
  ctx.fillText(wordmark.text, wordmark.x, wordmark.baseline);
};

// A canvas does not repaint when a font arrives, so the card waits for it. The
// font comes in several files by alphabet; only the ones this text needs load.
const FONT_WAIT_MS = 4000;
const cardFaces = [CARD_FONT_WEIGHT, CARD_WORDMARK_WEIGHT].map(
  (weight) => `${weight} 100px ${CARD_FONT_NAME}`,
);
const cardFonts = (): FontFaceSet | undefined =>
  typeof document === "undefined" ? undefined : document.fonts;

export const cardFontReady = (text: string): boolean => {
  const fonts = cardFonts();
  return !fonts || cardFaces.every((face) => fonts.check(face, `${text}Palindromaker`));
};

// Settles even when the font cannot load: the card is then drawn in the
// fallback, as the page is.
export const loadCardFont = async (text: string): Promise<void> => {
  const fonts = cardFonts();
  if (!fonts) return;
  await Promise.race([
    Promise.allSettled(cardFaces.map((face) => fonts.load(face, `${text}Palindromaker`))),
    new Promise((resolve) => setTimeout(resolve, FONT_WAIT_MS)),
  ]);
};

// the anchor-download every browser understands; the caller has already
// turned the canvas into a PNG
export { downloadBlob } from "@/lib/download";
