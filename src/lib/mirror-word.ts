import { isLetter, normalizeText } from "@/lib/check-palindrome";

// segment by grapheme cluster so astral/emoji letters survive the round trip
// (a plain [...word] split would cut them into unpaired surrogate halves)
const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

const letterSequence = (word: string): string =>
  Array.from(normalizeText(word)).filter(isLetter).join("");

const reverseLetters = (letters: string): string => Array.from(letters).reverse().join("");

// the spelling of a word with its order reversed — its mirror in the
// letter-space sense, computed accent/case-preserving. Grapheme reversal is
// right for ordinary scripts, but a grapheme can normalize into several
// letters (a Hangul syllable): reversing syllables does not reverse those
// letters. When that happens, fall back to the normalized letter sequence
// its mirror must actually be.
export const mirrorWord = (word: string): string => {
  const byGrapheme = [...graphemes.segment(word)]
    .reverse()
    .map((s) => s.segment)
    .join("");
  const letters = letterSequence(word);
  return letterSequence(byGrapheme) === reverseLetters(letters)
    ? byGrapheme
    : reverseLetters(letters);
};

// whether a word is its own mirror, the test both the finder's "palindrome"
// marker and the word-insert planner use. Compare the normalized letter
// sequence with its reverse, not just the normalized spelling: a Hangul
// syllable's jamo are not reversed by reversing the grapheme.
export const mirrorsItself = (word: string): boolean => {
  const letters = letterSequence(word);
  if (letters === "") {
    return normalizeText(mirrorWord(word)) === normalizeText(word);
  }
  return letters === reverseLetters(letters);
};
