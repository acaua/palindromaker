import { mirroredStretch, unitEnd } from "@/lib/letter-space";
import type { LetterSpace } from "@/lib/letter-space";
import { linesOf, mirrorArc } from "@/lib/mirror-arc";
import type { ArcShape, Box, Point } from "@/lib/mirror-arc";

// Measures a rendered text for the mirror arc. The editor and the reader keep
// their letters in different coordinates, so each says how to find them.
export interface ArcSurface {
  // the element whose children are the paragraphs
  root: Element;
  reading: LetterSpace;
  // the normalized text the letters index into
  text: string;
  // puts the range around the characters at two of the letters' coordinates
  select: (range: Range, from: number, to: number) => void;
}

// A paragraph the curve passes behind. Its outline is painted over the curve,
// in the sheet's color, so the curve stops short of every letter.
interface Outline {
  text: string;
  // CSS properties, by their DOM names
  style: {
    left: number;
    top: number;
    width: number;
    fontSize: string;
    lineHeight: string;
    whiteSpace: string;
    overflowWrap: "normal" | "break-word" | "anywhere";
  };
}

export interface ArcDrawing extends ArcShape {
  outlines: Outline[];
}

// Where a run of letters is on screen. Measured word by word: a space at the
// end of a line hangs past the text's edge.
const measure = (
  { reading, text, select }: ArcSurface,
  [from, to]: [number, number],
  origin: DOMRect,
): Box[] => {
  const range = document.createRange();
  const pieces: Box[] = [];
  let start: number | undefined;
  let end: number | undefined;
  const flush = () => {
    if (start === undefined || end === undefined) return;
    select(range, start, end);
    for (const rect of range.getClientRects()) {
      pieces.push({
        left: rect.left - origin.left,
        right: rect.right - origin.left,
        top: rect.top - origin.top,
        bottom: rect.bottom - origin.top,
      });
    }
    start = undefined;
    end = undefined;
  };
  let previous: number | undefined;
  for (let ordinal = from; ordinal <= to; ordinal++) {
    const letter = reading.letters[ordinal];
    if (!letter) continue;
    if (previous !== undefined && unitEnd(text, previous) !== letter.text) flush();
    previous = letter.text;
    // one character can expand into letters without a position of their own
    if (letter.at === undefined) continue;
    start ??= letter.at;
    end = letter.at;
  }
  flush();
  return linesOf(pieces);
};

// where the text turns: the middle of a lone center, or between a pair
const centerPoint = (surface: ArcSurface, origin: DOMRect): Point | undefined => {
  const count = surface.reading.letters.length;
  const middle = Math.ceil(count / 2) - 1;
  const box = measure(surface, [middle, middle], origin)[0];
  if (!box) return undefined;
  return {
    x: count % 2 === 1 ? (box.left + box.right) / 2 : box.right,
    y: (box.top + box.bottom) / 2,
  };
};

const outlinesOf = (root: Element, { from, to }: ArcShape["turn"], origin: DOMRect) => {
  const outlines: Outline[] = [];
  for (const paragraph of root.children) {
    const rect = paragraph.getBoundingClientRect();
    const top = rect.top - origin.top;
    if (!paragraph.textContent || top > to.y || rect.bottom - origin.top < from.y) continue;
    // whatever decides where its lines break
    const { fontSize, lineHeight, whiteSpace, overflowWrap } = getComputedStyle(paragraph);
    outlines.push({
      text: paragraph.textContent,
      style: {
        left: rect.left - origin.left,
        top,
        width: rect.width,
        fontSize,
        lineHeight,
        whiteSpace,
        overflowWrap: overflowWrap as Outline["style"]["overflowWrap"],
      },
    });
  }
  return outlines;
};

// The arc for the word around a letter, in the coordinates of `layer`. Null
// when the word has no mirror, or is not on screen.
export const drawArc = (
  surface: ArcSurface,
  ordinal: number,
  layer: Element,
  // an element at the bottom of the sheet the curve must stay above, if shown
  floor: Element | null = null,
): ArcDrawing | null => {
  const { root, reading, text } = surface;
  const stretch = mirroredStretch(reading, text, ordinal);
  if (!stretch) return null;

  const origin = layer.getBoundingClientRect();
  const arc = mirrorArc({
    first: measure(surface, stretch.first, origin),
    second: measure(surface, stretch.second, origin),
    center: centerPoint(surface, origin),
    lineHeight: Number.parseFloat(getComputedStyle(root).lineHeight),
    width: origin.width,
    textEnd: (root.lastElementChild?.getBoundingClientRect().bottom ?? 0) - origin.top,
    floor: (floor?.getBoundingClientRect().top ?? origin.bottom) - origin.top,
  });
  return arc && { ...arc, outlines: arc.crosses ? outlinesOf(root, arc.turn, origin) : [] };
};

// The text wraps again when its width or its font changes. Calls back once at
// the start too, as a ResizeObserver does; returns the cleanup.
export const watchWrapping = (layer: Element, onChange: () => void): (() => void) => {
  const observer = new ResizeObserver(onChange);
  observer.observe(layer);
  document.fonts?.addEventListener("loadingdone", onChange);
  return () => {
    observer.disconnect();
    document.fonts?.removeEventListener("loadingdone", onChange);
  };
};
