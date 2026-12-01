import type { Letter } from "@/lib/letter-space";

// Mirror-editing position math.
//
// The palindrome checker only pairs letters, so all counting happens in
// "letter space": punctuation and the separators between blocks are invisible
// and every insertion/deletion point maps to exactly one symmetric point.
//
// Every function here works on `reading.letters` from analyzeDoc: the letter
// in order, indexed by ordinal, with its document position in `at`.

// number of letters whose document position is before docPos
export const countLettersBefore = (letters: readonly Letter[], docPos: number): number => {
  let count = 0;
  for (const letter of letters) {
    if (letter.at !== undefined && letter.at < docPos) {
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

// doc position (pre-edit coordinates) where a character inserted before
// letter ordinal pL must be duplicated so the text stays a palindrome;
// undefined when there is no mirror position (empty text: the first letter
// becomes the center)
export const mirrorInsertDocPos = (letters: readonly Letter[], pL: number): number | undefined => {
  const total = letters.length;
  if (total === 0) {
    return undefined;
  }

  const mirror = total - pL;
  if (mirror === total) {
    // insertion at the very start mirrors to after the last letter
    const last = letters[total - 1]?.at;
    return last === undefined ? undefined : last + 1;
  }
  return letters[mirror]?.at;
};

// doc position (pre-edit coordinates) of the letter paired with the letter
// deleted at letter ordinal dL; undefined when the deleted letter is the
// center
export const mirrorDeleteDocPos = (letters: readonly Letter[], dL: number): number | undefined => {
  const total = letters.length;
  if (total === 0) {
    return undefined;
  }

  const mirror = total - 1 - dL;
  if (mirror === dL) {
    return undefined;
  }
  return letters[mirror]?.at;
};
