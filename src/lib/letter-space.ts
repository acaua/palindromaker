import checkPalindrome, { codePointUnits, isLetter } from "@/lib/check-palindrome";

// The reading, in letter space: one entry per letter the checker pairs,
// carrying the coordinate the caller works in. The editor's coordinate is a
// document position, the reader's is a grapheme index; everything else —
// ordinals, mirrors, Center, Gap — is the same, so it is derived once here.
//
// `checkPalindrome` still speaks normalized text indexes. This module is the
// one place that turns them into letter space, which is the space the domain
// counts in (CONTEXT.md: "Letter space").
export interface Letter {
  // position in letter space, 0-based
  ordinal: number;
  // normalized text index of the letter's first unit
  text: number;
  // the caller's coordinate; undefined when normalization expanded one
  // source character into several and only the first kept a position
  at: number | undefined;
  // the mirror letter's ordinal, undefined for an unpaired letter
  mirror: number | undefined;
}

export interface LetterSpace {
  letters: Letter[];
  // letter ordinals, inclusive
  center: [number, number] | undefined;
  // letter ordinals, inclusive; `gapText` is the checker's inclusive text
  // range, so a caller can paint the punctuation between the letters too
  gap: [number, number] | undefined;
  gapText: [number, number] | undefined;
  isPalindrome: boolean;
  // where each ink applies, in normalized text indexes: the first ink before
  // `firstEnd`, the second from `secondStart`. They meet in a palindrome and
  // stand on either side of the Gap otherwise. Undefined without letters.
  inks: { firstEnd: number; secondStart: number } | undefined;
  // normalized text index -> letter ordinal
  ordinalAt: Array<number | undefined>;
  // letter ordinal -> normalized text index
  textAt: number[];
}

// the two halves of a matched text, by the color they are written in
export type Ink = "first" | "second";

// a lone center belongs to the first half
export const inkOf = (letters: readonly Letter[], ordinal: number): Ink =>
  ordinal < letters.length / 2 ? "first" : "second";

// which half of the Center a letter plays; a lone center is both halves at
// once. The palette paints these roles, it does not decide them.
export type CenterHalf = "left" | "right" | "both";

export interface CenterHalves {
  start: CenterHalf;
  end: CenterHalf;
}

export const centerHalves = (center: [number, number] | undefined): CenterHalves | undefined => {
  if (center === undefined) return undefined;
  return center[0] === center[1] ? { start: "both", end: "both" } : { start: "left", end: "right" };
};

// the text index after the code point at `index`
export const unitEnd = (text: string, index: number): number =>
  index + ((text.codePointAt(index) ?? 0) > 0xffff ? 2 : 1);

export const buildLetterSpace = (
  normalized: string,
  coordinateAt: (textIndex: number) => number | undefined,
): LetterSpace => {
  const result = checkPalindrome(normalized);

  // first pass: which normalized text index is which letter. Text indexes
  // are UTF-16 starts, so an astral letter occupies two code units but one
  // ordinals entry, at its start.
  const ordinalAt: Array<number | undefined> = Array.from({ length: normalized.length });
  const textAt: number[] = [];
  for (const unit of codePointUnits(normalized)) {
    if (!isLetter(unit.char)) continue;
    ordinalAt[unit.start] = textAt.length;
    textAt.push(unit.start);
  }

  // second pass: mirrors and coordinates, now that every ordinal is known
  const letters: Letter[] = textAt.map((text, ordinal) => {
    const mirroredText = result.mirror[text];
    return {
      ordinal,
      text,
      at: coordinateAt(text),
      mirror: mirroredText === undefined ? undefined : ordinalAt[mirroredText],
    };
  });

  const toOrdinals = ([from, to]: [number, number]): [number, number] | undefined => {
    const start = ordinalAt[from];
    const end = ordinalAt[to];
    return start === undefined || end === undefined ? undefined : [start, end];
  };

  // punctuation goes with its half: the second starts at the second center
  // letter, or right after a lone one
  const inksFor = (): LetterSpace["inks"] => {
    if (result.gap)
      return { firstEnd: result.gap[0], secondStart: unitEnd(normalized, result.gap[1]) };
    if (!result.center) return undefined;
    const [start, end] = result.center;
    const turn = start === end ? unitEnd(normalized, end) : end;
    return { firstEnd: turn, secondStart: turn };
  };

  return {
    letters,
    center: result.center ? toOrdinals(result.center) : undefined,
    gap: result.gap ? toOrdinals(result.gap) : undefined,
    gapText: result.gap,
    isPalindrome: result.isPalindrome,
    inks: inksFor(),
    ordinalAt,
    textAt,
  };
};

// Two runs of letters that mirror each other, as inclusive ordinals.
export interface MirroredStretch {
  first: [number, number];
  second: [number, number];
}

// The word around a letter and the letters that mirror it. A word is a run of
// letters with nothing between them; one across the center is cut there, so its
// two parts mirror each other. Null for a lone center and for a word with a
// letter that has no mirror.
export const mirroredStretch = (
  { letters }: Pick<LetterSpace, "letters">,
  // the normalized text the letters index into
  text: string,
  ordinal: number,
): MirroredStretch | null => {
  const last = letters.length - 1;
  const letter = letters[ordinal];
  if (letter?.mirror === undefined || letter.mirror === ordinal) return null;

  const touches = (left: number): boolean => {
    const a = letters[left];
    const b = letters[left + 1];
    return a !== undefined && b !== undefined && unitEnd(text, a.text) === b.text;
  };
  const inFirst = ordinal < last - ordinal;
  const sameHalf = (other: number) => (inFirst ? other < last - other : other > last - other);
  let from = ordinal;
  let to = ordinal;
  while (from > 0 && sameHalf(from - 1) && touches(from - 1)) from--;
  while (to < last && sameHalf(to + 1) && touches(to)) to++;
  for (let index = from; index <= to; index++) {
    if (letters[index]?.mirror === undefined) return null;
  }

  const word: [number, number] = [from, to];
  const mirror: [number, number] = [last - to, last - from];
  return inFirst ? { first: word, second: mirror } : { first: mirror, second: word };
};
