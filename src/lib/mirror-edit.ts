import type { Letter } from "@/lib/letter-space";

// Mirror-editing position math.
//
// The palindrome checker only pairs letters, so all counting happens in
// "letter space": punctuation and the separators between blocks are invisible
// and every insertion/deletion point maps to exactly one symmetric point.
//
// Every function here works on `reading.letters` from analyzeDoc: the letter
// in order, indexed by ordinal, with its document position in `at`.

// the ordinal of the letter that starts the source character a letter
// came from: the letter's own when it has a position, otherwise the
// nearest earlier letter's — a normalization expansion (a Hangul
// syllable) shares one source character, and only its first letter
// carries a position
const headOrdinalOf = (letters: readonly Letter[], ordinal: number): number => {
  let index = ordinal;
  while (index > 0 && letters[index]?.at === undefined) {
    index -= 1;
  }
  return index;
};

// the source character's position of the letter at `ordinal`
const sourcePosOf = (letters: readonly Letter[], ordinal: number): number | undefined =>
  letters[headOrdinalOf(letters, ordinal)]?.at;

// number of letters whose source character ends before docPos: the
// caret's insertion point in letter space. A letter a normalization
// expanded into keeps no position of its own, but it still sits inside
// its source character, so a caret past that character has passed every
// letter it expanded into
export const countLettersBefore = (letters: readonly Letter[], docPos: number): number => {
  let count = 0;
  // the source character of the letters seen so far: a head letter's own
  // position, inherited by the expansion letters that follow it
  let source: number | undefined = undefined;
  for (const letter of letters) {
    if (letter.at !== undefined) {
      source = letter.at;
    }
    if (source !== undefined && source < docPos) {
      count += 1;
    }
  }
  return count;
};

// letter index of the letter that starts exactly at docPos
export const letterAtDocPos = (letters: readonly Letter[], docPos: number): number | undefined => {
  const index = letters.findIndex((letter) => letter.at === docPos);
  return index === -1 ? undefined : index;
};

// Minimal document surface needed to measure one source character in UTF-16
// units (a ProseMirror Node satisfies it).
export interface SourceDoc {
  content: { size: number };
  textBetween: (from: number, to: number, blockSeparator?: string, leafText?: string) => string;
}

// UTF-16 length of the source character starting at docPos: 2 for an astral
// code point, 1 for a BMP character. Callers that insert or delete mirror
// positions use this so a decoration or edit never lands inside a surrogate
// pair.
export const sourceCharLengthAt = (doc: SourceDoc, docPos: number): number => {
  if (docPos < 0 || docPos >= doc.content.size) return 1;
  const end = Math.min(docPos + 2, doc.content.size);
  const codePoint = doc.textBetween(docPos, end, "\n", "\n").codePointAt(0);
  return codePoint !== undefined && codePoint > 0xffff ? 2 : 1;
};

// doc position (pre-edit coordinates) where a character inserted before
// letter ordinal pL must be duplicated so the text stays a palindrome;
// undefined when there is no whole-character mirror position (empty text,
// or the mirror point falls inside a character a normalization expanded
// into)
export const mirrorInsertDocPos = (
  letters: readonly Letter[],
  pL: number,
  charLengthAt: (docPos: number) => number = () => 1,
): number | undefined => {
  const total = letters.length;
  if (total === 0) {
    return undefined;
  }

  const mirror = total - pL;
  if (mirror === total) {
    // insertion at the very start mirrors to after the last source
    // character — the letter it lands before may be an expansion letter
    // sharing one, and the character itself may be an astral code point
    const last = sourcePosOf(letters, total - 1);
    return last === undefined ? undefined : last + charLengthAt(last);
  }
  // the mirror point sits before letter `mirror`: a letter with a position
  // starts its source character there, so the insert lands before it; an
  // expansion letter shares its source character with an earlier letter,
  // and the point then falls inside that character, where no whole-
  // character insertion can put the new letter at the right ordinal
  const letter = letters[mirror];
  return letter?.at === undefined ? undefined : letter.at;
};

// the source characters that must be deleted along with the character at
// letter ordinal dL (pre-edit coordinates, ascending; the caller deletes
// back-to-front so earlier positions stay valid) so what remains still
// reads the same both ways; empty when the deleted letters are the
// center and nothing else must go.
//
// Deleting one letter can cascade: the mirror letter may live inside a
// character a normalization expanded into (a Hangul syllable), whose
// other letters have mirrors of their own — so the set closes over the
// pairing until every removed letter's mirror is removed with it.
export const mirrorDeleteDocPoses = (letters: readonly Letter[], dL: number): number[] => {
  const total = letters.length;
  if (total === 0) {
    return [];
  }

  // the letter ranges of the source characters that must go, as
  // [start, end). Ranges are disjoint because each is one source
  // character's full letter span
  const ranges: Array<[number, number]> = [];
  const covered = (ordinal: number): boolean =>
    ranges.some(([start, end]) => ordinal >= start && ordinal < end);

  // the source character of the letter at `ordinal`, as its full letter
  // range: its head plus the letters the normalization expanded into
  const addRange = (ordinal: number): void => {
    const start = headOrdinalOf(letters, ordinal);
    let end = start + 1;
    while (end < total && letters[end]?.at === undefined) {
      end += 1;
    }
    if (!covered(start)) {
      ranges.push([start, end]);
    }
  };

  // the deleted character's own letters seed the closure
  addRange(dL);
  // ranges grows while the loop walks it: each letter's mirror pulls its
  // whole source character in, until the removed set is symmetric
  for (let index = 0; index < ranges.length; index++) {
    const [start, end] = ranges[index];
    for (let ordinal = start; ordinal < end; ordinal++) {
      const mirror = letters[ordinal]?.mirror;
      if (mirror !== undefined && !covered(mirror)) {
        addRange(mirror);
      }
    }
  }

  // the user's step already deleted the character at dL; the rest is the
  // plugin's half of the edit
  const deleted = letters[dL]?.at;
  return ranges
    .map(([start]) => letters[start]?.at)
    .filter((pos): pos is number => pos !== undefined && pos !== deleted)
    .sort((a, b) => a - b);
};
