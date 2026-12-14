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
  // normalized text index -> letter ordinal
  ordinalAt: Array<number | undefined>;
  // letter ordinal -> normalized text index
  textAt: number[];
}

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

  return {
    letters,
    center: result.center ? toOrdinals(result.center) : undefined,
    gap: result.gap ? toOrdinals(result.gap) : undefined,
    gapText: result.gap,
    isPalindrome: result.isPalindrome,
    ordinalAt,
    textAt,
  };
};
