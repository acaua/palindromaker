// The shape of the mirror arc, for any surface that can say where its letters
// are. Boxes are in the coordinates of the drawing they go into.
export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

// below the letters, clear of the caret letter's own underline
const DROP = 3;
// how close to the drawing's sides the bow may come
const SIDE = 20;
// the space beside the words that is enough for it to open there
const ROOM = 86;
// the deepest curve between two lines, and under the last one
const SHALLOW = 14;
const DEEP = 70;

const onOneLine = (a: Box, b: Box): boolean => Math.abs(a.top - b.top) < 6;

// One box per line, from the pieces the browser reports: a highlighted letter
// splits a word in several.
export const linesOf = (pieces: readonly Box[]): Box[] => {
  const lines: Box[] = [];
  for (const piece of pieces) {
    if (piece.right - piece.left < 0.5) continue;
    const line = lines.at(-1);
    if (line && onOneLine(line, piece)) {
      line.left = Math.min(line.left, piece.left);
      line.right = Math.max(line.right, piece.right);
    } else {
      lines.push({ ...piece });
    }
  }
  return lines;
};

const widest = (boxes: readonly Box[]): Box | undefined =>
  boxes.reduce<Box | undefined>(
    (best, box) => (best && best.right - best.left >= box.right - box.left ? best : box),
    undefined,
  );

const n = (value: number): string => String(Math.round(value * 10) / 10);

export interface Point {
  x: number;
  y: number;
}

export interface ArcShape {
  // SVG paths: the line under each run, and the curve joining them
  first: string;
  second: string;
  curve: string;
  // the line the curve's two colors run along, and how far along it (0 to 1)
  // they change over
  turn: { from: Point; to: Point; at: number };
  // whether the curve passes behind lines of text
  crosses: boolean;
}

const underline = (boxes: readonly Box[]): string =>
  boxes.map((box) => `M${n(box.left + 1)} ${n(box.bottom + DROP)}H${n(box.right - 1)}`).join("");

const turnAt = (value: number | undefined, from: number, to: number): number =>
  value === undefined || from === to
    ? 0.5
    : Math.min(0.85, Math.max(0.15, (value - from) / (to - from)));

// Underlines both runs on every line they take and joins their widest parts:
// below the line they share, through the space to the next line, or in a bow
// behind the text when they are farther apart.
export const mirrorArc = ({
  first,
  second,
  center,
  lineHeight,
  width,
  textEnd,
  floor,
}: {
  // one box per line; `first` comes first in the text
  first: readonly Box[];
  second: readonly Box[];
  // where the text turns, if that is on screen
  center: Point | undefined;
  lineHeight: number;
  // the width of the drawing
  width: number;
  // the bottom of the text, and of the free space below it
  textEnd: number;
  floor: number;
}): ArcShape | null => {
  const a = widest(first);
  const b = widest(second);
  if (!a || !b) return null;

  const from = { x: (a.left + a.right) / 2, y: a.bottom + DROP };
  const lines = { first: underline(first), second: underline(second) };
  const x = (b.left + b.right) / 2;

  if (onOneLine(a, b)) {
    const to = { x, y: b.bottom + DROP };
    const between = Math.min(lineHeight - (a.bottom - a.top) - 2, SHALLOW);
    // under the last line it can open up; it reaches three quarters of the way
    // to its control points
    const isLastLine = textEnd - b.bottom < lineHeight / 2;
    const free = ((floor - from.y) * 4) / 3;
    const depth = isLastLine
      ? Math.max(Math.min(DEEP, SHALLOW + Math.abs(to.x - from.x) * 0.3, free), between)
      : between;
    const low = n(from.y + depth);
    return {
      ...lines,
      curve: `M${n(from.x)} ${n(from.y)}C${n(from.x)} ${low} ${n(to.x)} ${low} ${n(to.x)} ${n(from.y)}`,
      turn: { from, to: { x: to.x, y: from.y }, at: turnAt(center?.x, from.x, to.x) },
      crosses: false,
    };
  }

  // it reaches the second run from above
  const near = b.top - a.top < lineHeight * 1.5;
  const to = { x, y: b.top + (near ? DROP : 1) };
  const turn = {
    from: { x: 0, y: from.y },
    to: { x: 0, y: to.y },
    at: turnAt(center?.y, from.y, to.y),
  };
  if (near) {
    const gap = b.top - from.y;
    return {
      ...lines,
      curve: `M${n(from.x)} ${n(from.y)}C${n(from.x)} ${n(from.y + gap * 0.9)} ${n(to.x)} ${n(b.top - gap * 0.6)} ${n(to.x)} ${n(to.y)}`,
      turn,
      crosses: false,
    };
  }

  // the bow opens to the right unless the words are already there
  const height = to.y - from.y;
  const middle = (from.x + to.x) / 2;
  const toRight = width - Math.max(from.x, to.x) > ROOM || middle < width * 0.55;
  const reach = Math.min(height * 0.55, width * 0.6);
  // halfway along, three quarters of its place comes from the control points
  const limit = ((toRight ? width - SIDE : SIDE) - middle / 4) / 0.75;
  const pull = toRight ? Math.min(middle + reach, limit) : Math.max(middle - reach, limit);
  return {
    ...lines,
    curve: `M${n(from.x)} ${n(from.y)}C${n(pull)} ${n(from.y + height * 0.18)} ${n(pull)} ${n(to.y - height * 0.18)} ${n(to.x)} ${n(to.y)}`,
    turn,
    crosses: true,
  };
};
