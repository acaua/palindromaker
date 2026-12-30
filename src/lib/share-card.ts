import type { Ink } from "@/lib/letter-space";
import type { ReaderAnalysis } from "@/lib/reader-analysis";
import { analyzeReaderText } from "@/lib/reader-analysis";

// The share card: one finished palindrome laid out as a picture. This module
// is pure: it needs a measure callback, not a canvas, so the wrapping, the
// fitting and the fold can be unit-tested in node. The painter in
// share-card-canvas.ts only draws what this returns.
export type CardFormat = "portrait" | "landscape";

export type CardLook = "fold" | "poster" | "arcs";

export interface CardFormatSpec {
  width: number;
  height: number;
  padX: number;
  padY: number;
  // the square the QR is drawn in, and the space kept clear around it and
  // above the wordmark
  qrBox: number;
  gap: number;
  wordmarkSize: number;
  // the comfortable type range; below minFont only pathological text goes
  minFont: number;
  maxFont: number;
  // how far a text of one word may grow
  maxWordFont: number;
  // the smallest type Arcs is offered at
  minArcsFont: number;
}

export const CARD_FORMATS: Record<CardFormat, CardFormatSpec> = {
  portrait: {
    width: 1080,
    height: 1350,
    padX: 88,
    padY: 88,
    qrBox: 240,
    gap: 48,
    wordmarkSize: 42,
    minFont: 20,
    maxFont: 180,
    maxWordFont: 420,
    minArcsFont: 48,
  },
  landscape: {
    width: 1200,
    height: 630,
    padX: 72,
    padY: 60,
    qrBox: 200,
    gap: 36,
    wordmarkSize: 34,
    minFont: 16,
    maxFont: 150,
    maxWordFont: 280,
    minArcsFont: 48,
  },
};

export type MeasureText = (text: string, font: string) => number;

export const CARD_FONT_NAME = '"Bricolage Grotesque Variable"';
export const CARD_FONT_WEIGHT = 800;
export const CARD_WORDMARK_WEIGHT = 600;

// the one font the model measures with and the painter draws with
export const cardFont = (size: number, weight: number = CARD_FONT_WEIGHT): string =>
  `${weight} ${size}px ${CARD_FONT_NAME}, "Bricolage Fallback", ui-sans-serif, system-ui, sans-serif`;

// Vertical measures, multiplied by the font size. A center block covers an
// accented capital and a descender, and two lines never reach each other's.
export const CARD_LINE_HEIGHT = 1.18;
export const CARD_BLOCK_ABOVE = 0.9;
export const CARD_BLOCK_BELOW = 0.25;
const BLOCK_HEIGHT = CARD_BLOCK_ABOVE + CARD_BLOCK_BELOW;
const PARAGRAPH_GAP = 0.6;
const ARC_TOP = 0.34;
// an arc's depth for each unit of its width
const ARC_DEPTH = 0.4;
const ARC_MIN_DEPTH = 0.75;

// The center word is larger than the rest, more so on a long text, whose type
// is smaller.
const LONG_TEXT = 40;
const CENTER_SCALE = 1.25;
const CENTER_SCALE_LONG = 1.4;

export interface CardRun {
  text: string;
  ink: Ink;
  // a center letter, drawn on a solid block; always a run of its own
  center: boolean;
  x: number;
  width: number;
}

export interface CardLine {
  // top of the line box, in card pixels
  y: number;
  baseline: number;
  fontSize: number;
  width: number;
  runs: CardRun[];
}

// half an ellipse under the text, joining a letter to its mirror
export interface CardArc {
  x: number;
  y: number;
  radiusX: number;
  radiusY: number;
}

export interface CardWordmark {
  text: string;
  x: number;
  baseline: number;
  align: "left" | "right";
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
  // the size of the text; the fold's center word has its own
  fontSize: number;
  lines: CardLine[];
  // where the card changes color, in the fold
  fold: number | null;
  // which line crosses the fold, when a word holds the center
  foldLine: number | null;
  arcs: CardArc[];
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
  measure: MeasureText;
}

interface Glyph {
  value: string;
  ink: Ink;
  center: boolean;
  // flat grapheme index, to find a letter's mirror
  index: number;
}

type Word = Glyph[];

interface Content {
  // Single line breaks are soft: the lines are joined and wrap by width. A
  // blank line starts a new paragraph. Dropping whitespace also keeps two
  // thousand newlines from becoming a two-thousand-row card.
  paragraphs: Word[][];
  length: number;
  steps: ReaderAnalysis["steps"];
}

const readContent = (text: string): Content => {
  const analysis = analyzeReaderText(text);
  const paragraphs: Word[][] = [];
  let paragraph: Word[] = [];
  let word: Word = [];
  let length = 0;

  const endWord = () => {
    if (word.length > 0) paragraph.push(word);
    word = [];
  };
  const endParagraph = () => {
    if (paragraph.length > 0) paragraphs.push(paragraph);
    paragraph = [];
  };

  for (const line of analysis.lines) {
    let blank = true;
    for (const { value, role, index } of line.graphemes) {
      if (value.trim() === "") {
        endWord();
        continue;
      }
      blank = false;
      length += 1;
      word.push({ value, ink: role.ink ?? "first", center: role.center !== undefined, index });
    }
    endWord();
    if (blank) endParagraph();
  }
  endParagraph();

  return { paragraphs, length, steps: analysis.steps };
};

// Widths grow in proportion to the size, so each piece of text is measured
// once however many sizes are tried.
const EM = 100;
type Widths = (text: string, size: number) => number;

const widthsWith = (measure: MeasureText): Widths => {
  const font = cardFont(EM);
  const cache = new Map<string, number>();
  return (text, size) => {
    let width = cache.get(text);
    if (width === undefined) {
      width = measure(text, font) / EM;
      cache.set(text, width);
    }
    return width * size;
  };
};

interface Run extends Omit<CardRun, "x" | "width"> {
  // each letter and where it starts in the run's text
  glyphs: Array<{ index: number; start: number; end: number }>;
}

// Letters drawn together, so the font can kern them; a center letter stands
// alone on its block.
const runsOf = (words: readonly Word[]): Run[] => {
  const runs: Run[] = [];
  for (const [position, word] of words.entries()) {
    if (position > 0) {
      const last = runs.at(-1);
      if (last && !last.center) last.text += " ";
      else runs.push({ text: " ", ink: last?.ink ?? "first", center: false, glyphs: [] });
    }
    for (const { value, ink, center, index } of word) {
      let run = runs.at(-1);
      if (!run || run.center || center || (run.ink !== ink && run.text !== " ")) {
        run = { text: "", ink, center, glyphs: [] };
        runs.push(run);
      }
      const start = run.text.length;
      run.text += value;
      run.ink = ink;
      run.glyphs.push({ index, start, end: run.text.length });
    }
  }
  return runs;
};

const widthOf = (words: readonly Word[], size: number, widths: Widths): number =>
  runsOf(words).reduce((total, run) => total + widths(run.text, size), 0);

const placeRuns = (
  words: readonly Word[],
  x: number,
  size: number,
  widths: Widths,
): { runs: CardRun[]; width: number } => {
  let at = x;
  const runs = runsOf(words).map(({ text, ink, center }) => {
    const width = widths(text, size);
    const run = { text, ink, center, x: at, width };
    at += width;
    return run;
  });
  return { runs, width: at - x };
};

// Wraps one paragraph by words. A word is broken only when it is wider than
// the line even at the smallest comfortable size; otherwise a word that does
// not fit rejects this size, and the result is null.
const wrap = (
  words: readonly Word[],
  size: number,
  maxWidth: number,
  minFont: number,
  widths: Widths,
): Word[][] | null => {
  const lines: Word[][] = [];
  let line: Word[] = [];
  let lineWidth = 0;
  const space = widths(" ", size);
  const flush = () => {
    if (line.length > 0) lines.push(line);
    line = [];
    lineWidth = 0;
  };

  for (const word of words) {
    const width = widthOf([word], size, widths);
    if (width <= maxWidth) {
      if (line.length > 0 && lineWidth + space + width > maxWidth) flush();
      lineWidth += width + (line.length > 0 ? space : 0);
      line.push(word);
      continue;
    }
    if (widthOf([word], Math.min(size, minFont), widths) <= maxWidth) return null;
    flush();
    let part: Word = [];
    for (const glyph of word) {
      const glyphWidth = widths(glyph.value, size);
      if (part.length > 0 && lineWidth + glyphWidth > maxWidth) {
        lines.push([part]);
        part = [];
        lineWidth = 0;
      }
      part.push(glyph);
      lineWidth += glyphWidth;
    }
    line = [part];
  }
  flush();
  return lines;
};

// Evens out the lines of a short paragraph, so none is left with a single
// small word: the narrowest width that still takes as many lines.
const BALANCED_LINES = 6;

const balance = (
  lines: Word[][],
  words: readonly Word[],
  size: number,
  maxWidth: number,
  minFont: number,
  widths: Widths,
): Word[][] => {
  if (lines.length < 2 || lines.length > BALANCED_LINES) return lines;
  let best = lines;
  let low = maxWidth / 2;
  let high = maxWidth;
  while (high - low > size / 10) {
    const middle = (low + high) / 2;
    const tried = wrap(words, size, middle, minFont, widths);
    if (tried && tried.length <= lines.length && tried.flat().length === words.length) {
      best = tried;
      high = middle;
    } else {
      low = middle;
    }
  }
  return best;
};

interface TextBlock {
  // one entry per line, with the space above it
  lines: Array<{ words: Word[]; space: number }>;
  height: number;
}

const wrapAll = (
  paragraphs: readonly Word[][],
  size: number,
  maxWidth: number,
  minFont: number,
  widths: Widths,
): TextBlock | null => {
  const block: TextBlock = { lines: [], height: 0 };
  for (const paragraph of paragraphs) {
    const wrapped = wrap(paragraph, size, maxWidth, minFont, widths);
    if (!wrapped) return null;
    const lines = balance(wrapped, paragraph, size, maxWidth, minFont, widths);
    for (const [index, words] of lines.entries()) {
      const space = index === 0 && block.lines.length > 0 ? size * PARAGRAPH_GAP : 0;
      block.lines.push({ words, space });
      block.height += space + size * CARD_LINE_HEIGHT;
    }
  }
  return block;
};

// puts a line's center block, not its letters, in the middle of its box
const baselineIn = (y: number, size: number): number =>
  y + size * ((CARD_LINE_HEIGHT - BLOCK_HEIGHT) / 2 + CARD_BLOCK_ABOVE);

const placeLine = (
  words: readonly Word[],
  x: number,
  y: number,
  fontSize: number,
  widths: Widths,
): CardLine => ({
  y,
  baseline: baselineIn(y, fontSize),
  fontSize,
  ...placeRuns(words, x, fontSize, widths),
});

const placeBlock = (
  block: TextBlock,
  x: number,
  top: number,
  size: number,
  widths: Widths,
): CardLine[] => {
  let y = top;
  return block.lines.map(({ words, space }) => {
    y += space;
    const line = placeLine(words, x, y, size, widths);
    y += size * CARD_LINE_HEIGHT;
    return line;
  });
};

// Where text may go. A QR code leaves two ways past it: the full width above
// it, or a narrower column beside it, down to the wordmark.
interface Area {
  width: number;
  bottom: number;
  // the QR's top edge with its clear space, when the text goes beside it
  narrowFrom: number;
  narrowWidth: number;
}

const areasFor = (spec: CardFormatSpec, withQr: boolean): Area[] => {
  const width = spec.width - spec.padX * 2;
  const bottom = spec.height - spec.padY - spec.wordmarkSize - spec.gap;
  if (!withQr) return [{ width, bottom, narrowFrom: Infinity, narrowWidth: width }];
  const qrTop = spec.height - spec.padY - spec.qrBox - spec.gap;
  return [
    { width, bottom: qrTop, narrowFrom: Infinity, narrowWidth: width },
    { width, bottom, narrowFrom: qrTop, narrowWidth: width - spec.qrBox - spec.gap },
  ];
};

interface Attempt {
  spec: CardFormatSpec;
  content: Content;
  size: number;
  area: Area;
  widths: Widths;
}

type Layout = Pick<ShareCardModel, "lines" | "fold" | "foldLine" | "arcs">;

const FLAT = { fold: null, foldLine: null, arcs: [] };

const layoutPoster = ({ spec, content, size, area, widths }: Attempt): Layout | null => {
  const block = wrapAll(content.paragraphs, size, area.narrowWidth, spec.minFont, widths);
  const room = area.bottom - spec.padY;
  if (!block || block.height > room) return null;
  const top = spec.padY + (room - block.height) / 2;
  return { ...FLAT, lines: placeBlock(block, spec.padX, top, size, widths) };
};

const oneLine = ({ paragraphs }: Content): Word[] | null =>
  paragraphs.length === 1 && paragraphs[0].length > 0 ? paragraphs[0] : null;

const layoutArcs = ({ spec, content, size, area, widths }: Attempt): Layout | null => {
  const words = oneLine(content);
  if (!words || widthOf(words, size, widths) > area.narrowWidth) return null;

  // where the middle of each letter is
  const middles = new Map<number, number>();
  let x = spec.padX;
  for (const run of runsOf(words)) {
    for (const { index, start, end } of run.glyphs) {
      const left = widths(run.text.slice(0, start), size);
      const right = widths(run.text.slice(0, end), size);
      middles.set(index, x + (left + right) / 2);
    }
    x += widths(run.text, size);
  }

  const pairs = content.steps.flatMap(({ graphemes: [a, b] }) => {
    const from = middles.get(a);
    const to = b === undefined ? undefined : middles.get(b);
    return from === undefined || to === undefined
      ? []
      : [{ x: (from + to) / 2, radius: Math.abs(to - from) / 2 }];
  });
  const widest = Math.max(0, ...pairs.map(({ radius }) => radius));

  // the arcs flatten a little rather than leave the card
  const above = baselineIn(0, size) + size * ARC_TOP;
  const room = area.bottom - spec.padY;
  const full = widest * 2 * ARC_DEPTH;
  const depth = Math.min(full, room - above);
  if (depth < full * ARC_MIN_DEPTH) return null;
  const top = spec.padY + (room - above - depth) / 2;
  return {
    ...FLAT,
    lines: [placeLine(words, spec.padX, top, size, widths)],
    arcs: pairs.map(({ x: middle, radius }) => ({
      x: middle,
      y: top + above,
      radiusX: radius,
      radiusY: widest === 0 ? 0 : (radius / widest) * depth,
    })),
  };
};

interface FoldParts {
  above: Word[][];
  // the word holding the center; null when it falls between two words
  center: Word | null;
  below: Word[][];
}

// Cuts the text at its center. `whole` keeps the center word in one piece;
// otherwise only its center letters stay on the fold, which is for writing
// without spaces.
const cutAtCenter = (paragraphs: Word[][], whole: boolean): FoldParts => {
  const words = paragraphs.flat();
  const holdsCenter = (word: Word) => word.some((glyph) => glyph.center);
  const firstWord = words.findIndex(holdsCenter);
  const lastWord = words.map(holdsCenter).lastIndexOf(true);
  const word = firstWord !== -1 && firstWord === lastWord ? words[firstWord] : null;
  const centers = word?.map((glyph) => glyph.center) ?? [];
  const cut = word && {
    from: whole ? 0 : centers.indexOf(true),
    to: whole ? word.length : centers.lastIndexOf(true) + 1,
  };

  const above: Word[][] = [];
  const below: Word[][] = [];
  let position = 0;
  for (const paragraph of paragraphs) {
    const before: Word[] = [];
    const after: Word[] = [];
    for (const current of paragraph) {
      if (current === word && cut) {
        before.push(word.slice(0, cut.from));
        after.push(word.slice(cut.to));
      } else {
        (position < lastWord ? before : after).push(current);
      }
      position += 1;
    }
    above.push(before.filter((part) => part.length > 0));
    below.push(after.filter((part) => part.length > 0));
  }
  return {
    above: above.filter((part) => part.length > 0),
    center: word && cut ? word.slice(cut.from, cut.to) : null,
    below: below.filter((part) => part.length > 0),
  };
};

const layoutFold = ({ spec, content, size, area, widths }: Attempt): Layout | null => {
  const fold = spec.height / 2;
  const { minFont } = spec;
  let parts = cutAtCenter(content.paragraphs, true);
  if (parts.center && widthOf([parts.center], Math.min(size, minFont), widths) > area.narrowWidth) {
    parts = cutAtCenter(content.paragraphs, false);
  }

  let centerSize = 0;
  if (parts.center) {
    const alone = parts.above.length === 0 && parts.below.length === 0;
    const scale = alone ? 1 : content.length > LONG_TEXT ? CENTER_SCALE_LONG : CENTER_SCALE;
    const reaches = fold + (size * scale * CARD_LINE_HEIGHT) / 2;
    const maxWidth = reaches > area.narrowFrom ? area.narrowWidth : area.width;
    centerSize = Math.min(size * scale, (maxWidth / widthOf([parts.center], 1, widths)) * 0.999);
    // it gives up its extra size, but is never smaller than the rest
    if (centerSize < size) return null;
  }

  const above = wrapAll(parts.above, size, area.width, minFont, widths);
  const below = wrapAll(parts.below, size, area.narrowWidth, minFont, widths);
  if (!above || !below) return null;

  const half = (centerSize * CARD_LINE_HEIGHT) / 2;
  const top = fold - half - above.height;
  if (top < spec.padY || fold + half + below.height > area.bottom) return null;

  const lines = placeBlock(above, spec.padX, top, size, widths);
  const foldLine = parts.center ? lines.length : null;
  if (parts.center) {
    lines.push(placeLine([parts.center], spec.padX, fold - half, centerSize, widths));
  }
  lines.push(...placeBlock(below, spec.padX, fold + half, size, widths));
  return { lines, fold, foldLine, arcs: [] };
};

const LAYOUTS: Record<CardLook, (attempt: Attempt) => Layout | null> = {
  fold: layoutFold,
  poster: layoutPoster,
  arcs: layoutArcs,
};

// Arcs needs a pair to join, and the whole text on one line, large enough to
// read.
export const arcsFit = (text: string, format: CardFormat, measure: MeasureText): boolean => {
  const spec = CARD_FORMATS[format];
  const content = readContent(text);
  const words = oneLine(content);
  return (
    words !== null &&
    content.steps.some(({ graphemes }) => graphemes.length > 1) &&
    widthOf(words, spec.minArcsFont, widthsWith(measure)) <= spec.width - spec.padX * 2
  );
};

// Fit the card: the largest type that fits, keeping the QR while the text stays
// at a comfortable size. When it does not, the QR goes and the text wins; only
// pathological text goes below the comfortable floor.
export const buildShareCard = ({
  text,
  format,
  look = "fold",
  qr = null,
  measure,
}: BuildShareCardOptions): ShareCardModel => {
  const spec = CARD_FORMATS[format];
  const whole = readContent(text);
  const widths = widthsWith(measure);
  const isWord = whole.paragraphs.flat().length === 1;
  const largest = isWord ? spec.maxWordFont : spec.maxFont;

  const scan = (withQr: boolean, from: number, to: number, content = whole) => {
    for (let size = from; size >= to; size -= 2) {
      for (const area of areasFor(spec, withQr)) {
        const layout = LAYOUTS[look]({ spec, content, size, area, widths });
        if (layout) return { layout, size, withQr };
      }
    }
    return null;
  };

  const found =
    (qr ? scan(true, largest, spec.minFont) : null) ??
    scan(false, largest, spec.minFont) ??
    scan(false, spec.minFont - 2, 6) ??
    // hundreds of tiny paragraphs only fit as one
    scan(false, spec.minFont, 6, { ...whole, paragraphs: [whole.paragraphs.flat()] });
  const withQr = found?.withQr ?? false;
  const onRight = look === "fold" && !withQr;

  return {
    format,
    look,
    width: spec.width,
    height: spec.height,
    fontSize: found?.size ?? spec.minFont,
    ...(found?.layout ?? { ...FLAT, lines: [], fold: look === "fold" ? spec.height / 2 : null }),
    wordmark: {
      text: "Palindromaker",
      x: onRight ? spec.width - spec.padX : spec.padX,
      baseline: spec.height - spec.padY,
      align: onRight ? "right" : "left",
      fontSize: spec.wordmarkSize,
    },
    qr:
      qr && withQr
        ? {
            x: spec.width - spec.padX - spec.qrBox,
            y: spec.height - spec.padY - spec.qrBox,
            box: spec.qrBox,
            matrix: qr.matrix,
          }
        : null,
  };
};
