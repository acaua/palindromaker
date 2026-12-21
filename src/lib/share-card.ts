import type { ReaderGrapheme } from "@/lib/reader-analysis";
import { analyzeReaderText } from "@/lib/reader-analysis";

// The share card: one finished palindrome laid out as a picture. This module
// is pure — it needs a measure callback, not a canvas — so the wrapping, the
// font fitting and the highlight spans can be unit-tested in node. The
// painter in share-card-canvas.ts only draws what this returns.
export type CardFormat = "portrait" | "landscape";

export type CardLook = "paper" | "violet" | "editorial" | "ink";
export const CARD_LOOKS: readonly CardLook[] = ["paper", "violet", "editorial", "ink"];

export type CardFontFamily = "mono" | "sans" | "serif";
export type CardAlign = "center" | "left";
export type CardHighlightStyle = "block" | "marker" | "outline";

export interface CardLookStyle {
  font: CardFontFamily;
  wordmarkFont: CardFontFamily;
  highlight: CardHighlightStyle;
  align: CardAlign;
  // optional per-format layout tweaks on top of CARD_FORMATS
  formats?: Partial<Record<CardFormat, Partial<CardFormatSpec>>>;
}

export const CARD_LOOK_STYLES: Record<CardLook, CardLookStyle> = {
  paper: {
    font: "mono",
    wordmarkFont: "sans",
    highlight: "block",
    align: "center",
  },
  violet: {
    font: "mono",
    wordmarkFont: "sans",
    highlight: "marker",
    align: "center",
  },
  editorial: {
    font: "serif",
    wordmarkFont: "sans",
    highlight: "marker",
    align: "left",
    formats: {
      portrait: { padX: 96, maxFont: 72, minFont: 22 },
      landscape: { padX: 80, maxFont: 60, minFont: 18 },
    },
  },
  ink: {
    font: "mono",
    wordmarkFont: "sans",
    highlight: "outline",
    align: "center",
  },
};

// the highlights the card carries: the center and the two halves of the
// outermost mirror pair (the two purples the reader uses for an active pair)
export type CardFill = "center" | "pivot" | "mirror";

export interface CardFormatSpec {
  width: number;
  height: number;
  padX: number;
  padY: number;
  // the square the QR is drawn in, and how much room the footer keeps clear
  qrBox: number;
  footerGap: number;
  wordmarkSize: number;
  // the comfortable type range; below minFont only pathological text goes
  minFont: number;
  maxFont: number;
  // multiplied by the font size
  lineHeight: number;
}

export const CARD_FORMATS: Record<CardFormat, CardFormatSpec> = {
  portrait: {
    width: 1080,
    height: 1350,
    padX: 88,
    padY: 88,
    qrBox: 240,
    footerGap: 56,
    wordmarkSize: 34,
    minFont: 20,
    maxFont: 64,
    lineHeight: 1.35,
  },
  landscape: {
    width: 1200,
    height: 630,
    padX: 72,
    padY: 64,
    qrBox: 200,
    footerGap: 40,
    wordmarkSize: 28,
    minFont: 16,
    maxFont: 56,
    lineHeight: 1.35,
  },
};

export type MeasureText = (text: string, font: string) => number;

const FONT_STACKS: Record<CardFontFamily, string> = {
  mono: 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace',
  sans: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
  serif: 'ui-serif, Georgia, Cambria, "Times New Roman", serif',
};

// the one font stack the model measures with and the painter draws with
export const cardFont = (size: number, family: CardFontFamily = "mono"): string =>
  `${size}px ${FONT_STACKS[family]}`;

// the format spec for one look: the base format plus any look-specific tweaks
export const cardSpecFor = (format: CardFormat, look: CardLook): CardFormatSpec => {
  const base = CARD_FORMATS[format];
  const overrides = CARD_LOOK_STYLES[look].formats?.[format];
  return overrides ? { ...base, ...overrides } : base;
};

export interface CardRun {
  text: string;
  fill: CardFill | null;
  x: number;
  width: number;
}

export interface CardLine {
  // top of the line box, in card pixels
  y: number;
  baseline: number;
  width: number;
  runs: CardRun[];
}

export interface CardWordmark {
  text: string;
  x: number;
  baseline: number;
  fontSize: number;
}

export interface CardQrInput {
  // includes the quiet-zone border
  matrix: boolean[][];
}

export interface CardQr {
  x: number;
  y: number;
  box: number;
  matrix: boolean[][];
}

export interface ShareCardModel {
  format: CardFormat;
  look: CardLook;
  width: number;
  height: number;
  fontSize: number;
  lineHeight: number;
  lines: CardLine[];
  wordmark: CardWordmark;
  qr: CardQr | null;
}

export interface BuildShareCardOptions {
  text: string;
  format: CardFormat;
  look?: CardLook;
  // pre-encoded by share-card-qr.ts; null when it was too long or too dense
  qr?: CardQrInput | null;
  // the canvas passes its own measureText; tests pass a deterministic one
  measure?: MeasureText;
}

// counts code points, treating wide scripts and emoji as one em; only used
// when no canvas is available (tests, SSR-free fallbacks)
export const estimateMeasure: MeasureText = (text, font) => {
  const size = Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 16);
  let width = 0;
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    width += code > 0x2e7f ? size : size * 0.6;
  }
  return width;
};

interface Glyph {
  value: string;
  fill: CardFill | null;
  space: boolean;
}

const SPACE: Glyph = { value: " ", fill: null, space: true };

const trimSpaces = (glyphs: Glyph[]): Glyph[] => {
  let start = 0;
  let end = glyphs.length;
  while (start < end && glyphs[start].space) start += 1;
  while (end > start && glyphs[end - 1].space) end -= 1;
  return glyphs.slice(start, end);
};

const collapseSpaces = (glyphs: Glyph[]): Glyph[] => {
  const result: Glyph[] = [];
  for (const glyph of glyphs) {
    if (glyph.space && result.at(-1)?.space) continue;
    result.push(glyph);
  }
  return result;
};

// The text as paragraphs of glyphs. Single line breaks are soft (the lines
// are joined with one space and wrap by width); a blank line starts a new
// paragraph, which the layout separates with a small gap. Collapsing
// whitespace also keeps a document made of two thousand newlines from
// becoming a two-thousand-row card.
const prepareParagraphs = (text: string): Glyph[][] => {
  const analysis = analyzeReaderText(text);

  // the outermost pair gets the reader's two purples; a lone center is its
  // own mirror, so it only ever carries the center fill
  const outer = analysis.steps[0];
  const pair = new Map<number, CardFill>();
  if (outer && !outer.loneCenter) {
    const [pivot, mirror] = outer.graphemes;
    if (pivot !== undefined) pair.set(pivot, "pivot");
    if (mirror !== undefined && mirror !== pivot) pair.set(mirror, "mirror");
  }

  const glyphOf = (grapheme: ReaderGrapheme): Glyph => ({
    value: grapheme.value,
    // the center wins where the two roles would overlap (a one-letter
    // palindrome is both its center and its outermost pair)
    fill: grapheme.role.center ? "center" : (pair.get(grapheme.index) ?? null),
    space: grapheme.value.trim() === "",
  });

  const paragraphs: Glyph[][] = [];
  let current: Glyph[] = [];
  let pendingBreak = false;
  const flush = () => {
    if (current.length === 0) return;
    paragraphs.push(current);
    current = [];
  };

  for (const line of analysis.lines) {
    const content = trimSpaces(line.graphemes.map(glyphOf));
    if (content.length === 0) {
      if (current.length > 0) {
        flush();
        pendingBreak = true;
      }
      continue;
    }
    if (pendingBreak) {
      flush();
      pendingBreak = false;
    }
    if (current.length > 0) current.push(SPACE);
    current.push(...collapseSpaces(content));
  }
  flush();

  return paragraphs;
};

interface PositionedGlyph {
  glyph: Glyph;
  width: number;
}

interface LayoutLine {
  glyphs: PositionedGlyph[];
  width: number;
}

const lineWidthOf = (glyphs: PositionedGlyph[]): number =>
  glyphs.reduce((total, item) => total + item.width, 0);

// Wrap one paragraph by words, hard-breaking a word that is wider than the
// line. Spaces are re-inserted between words and dropped at line ends.
const wrapParagraph = (
  glyphs: Glyph[],
  maxWidth: number,
  font: string,
  measure: MeasureText,
): LayoutLine[] => {
  const measured = glyphs.map((glyph) => ({ glyph, width: measure(glyph.value, font) }));
  const spaceWidth = measure(SPACE.value, font);
  const lines: LayoutLine[] = [];
  let line: PositionedGlyph[] = [];
  let lineWidth = 0;

  const flush = () => {
    if (line.length === 0) return;
    lines.push({ glyphs: line, width: lineWidth });
    line = [];
    lineWidth = 0;
  };

  let index = 0;
  while (index < measured.length) {
    const word: PositionedGlyph[] = [];
    while (index < measured.length && !measured[index].glyph.space) {
      word.push(measured[index]);
      index += 1;
    }
    while (index < measured.length && measured[index].glyph.space) index += 1;
    if (word.length === 0) continue;

    const width = lineWidthOf(word);
    if (line.length > 0 && lineWidth + spaceWidth + width > maxWidth) flush();

    if (width > maxWidth) {
      // a word longer than the line: break it between glyphs
      for (const item of word) {
        if (line.length > 0 && lineWidth + item.width > maxWidth) flush();
        line.push(item);
        lineWidth += item.width;
      }
      continue;
    }

    if (line.length > 0) {
      line.push({ glyph: SPACE, width: spaceWidth });
      lineWidth += spaceWidth;
    }
    line.push(...word);
    lineWidth += width;
  }
  flush();

  return lines;
};

const buildRuns = (line: LayoutLine, startX: number): CardRun[] => {
  const runs: CardRun[] = [];
  let x = startX;
  for (const item of line.glyphs) {
    const last = runs.at(-1);
    if (last && last.fill === item.glyph.fill) {
      last.text += item.glyph.value;
      last.width += item.width;
    } else {
      runs.push({
        text: item.glyph.value,
        fill: item.glyph.fill,
        x,
        width: item.width,
      });
    }
    x += item.width;
  }
  return runs;
};

// One attempt at a font size. Returns null when the wrapped text does not
// fit the area the footer leaves; the caller tries smaller sizes.
const layoutAt = (
  paragraphs: Glyph[][],
  fontSize: number,
  format: CardFormat,
  look: CardLook,
  spec: CardFormatSpec,
  style: CardLookStyle,
  qr: CardQrInput | null,
  measure: MeasureText,
): ShareCardModel | null => {
  const font = cardFont(fontSize, style.font);
  const lineHeight = Math.round(fontSize * spec.lineHeight);
  const paragraphGap = Math.round(lineHeight * 0.55);
  const textWidth = spec.width - spec.padX * 2;
  const footerHeight =
    (qr ? Math.max(spec.qrBox, spec.wordmarkSize) : spec.wordmarkSize) + spec.footerGap;
  const textTop = spec.padY;
  const textBottom = spec.height - spec.padY - footerHeight;
  const areaHeight = textBottom - textTop;
  if (areaHeight <= 0 || textWidth <= 0) return null;

  const laid = paragraphs
    .map((paragraph) => wrapParagraph(paragraph, textWidth, font, measure))
    .filter((lines) => lines.length > 0);

  let contentHeight = 0;
  for (const [index, paragraph] of laid.entries()) {
    contentHeight += paragraph.length * lineHeight;
    if (index < laid.length - 1) contentHeight += paragraphGap;
  }
  if (contentHeight > areaHeight) return null;

  const startY = textTop + Math.max(0, (areaHeight - contentHeight) / 2);
  let y = startY;
  const lines: CardLine[] = [];
  for (const [index, paragraph] of laid.entries()) {
    for (const line of paragraph) {
      const lineX = style.align === "left" ? spec.padX : spec.padX + (textWidth - line.width) / 2;
      lines.push({
        y,
        baseline: y + Math.round(fontSize * 0.92),
        width: line.width,
        runs: buildRuns(line, lineX),
      });
      y += lineHeight;
    }
    if (index < laid.length - 1) y += paragraphGap;
  }

  return {
    format,
    look,
    width: spec.width,
    height: spec.height,
    fontSize,
    lineHeight,
    lines,
    wordmark: {
      text: "↔ Palindromaker",
      x: spec.padX,
      baseline: spec.height - spec.padY,
      fontSize: spec.wordmarkSize,
    },
    qr: qr
      ? {
          x: spec.width - spec.padX - spec.qrBox,
          y: spec.height - spec.padY - spec.qrBox,
          box: spec.qrBox,
          matrix: qr.matrix,
        }
      : null,
  };
};

// Fit the card: keep the QR while the text still fits at a comfortable size;
// when it does not, drop the QR and try again (the text always wins); only
// pathological text goes below the comfortable floor.
export const buildShareCard = ({
  text,
  format,
  look = "paper",
  qr = null,
  measure = estimateMeasure,
}: BuildShareCardOptions): ShareCardModel => {
  const spec = cardSpecFor(format, look);
  const style = CARD_LOOK_STYLES[look];
  const paragraphs = prepareParagraphs(text);

  const scan = (withQr: boolean, from: number, to: number): ShareCardModel | null => {
    for (let size = from; size >= to; size -= 2) {
      const model = layoutAt(
        paragraphs,
        size,
        format,
        look,
        spec,
        style,
        withQr ? qr : null,
        measure,
      );
      if (model) return model;
    }
    return null;
  };

  const fitted =
    (qr ? scan(true, spec.maxFont, spec.minFont) : null) ??
    scan(false, spec.maxFont, spec.minFont) ??
    scan(false, spec.minFont - 2, 8);

  if (fitted) return fitted;

  // last resort for input beyond the share limit: the smallest size, even if
  // the text then overflows the reserved area
  const fallback = layoutAt(paragraphs, 8, format, look, spec, style, null, measure);
  if (fallback) return fallback;

  return {
    format,
    look,
    width: spec.width,
    height: spec.height,
    fontSize: 8,
    lineHeight: Math.round(8 * spec.lineHeight),
    lines: [],
    wordmark: {
      text: "↔ Palindromaker",
      x: spec.padX,
      baseline: spec.height - spec.padY,
      fontSize: spec.wordmarkSize,
    },
    qr: null,
  };
};
