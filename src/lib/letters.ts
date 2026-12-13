import checkPalindrome, { isLetter, normalizedUnits } from "@/lib/check-palindrome";

// The shared reading helpers: a palindrome's identity for dedupe, its letter
// count, and whether the text reads both ways. Text-only, so every store can
// use them without TipTap.
//
// Letters are collected with the checker's own per-code-unit walk, not
// `Array.from(normalizeText(text))`: an astral letter whose surrogate halves
// the checker never sees is not a letter here either, so the library and the
// editor cannot disagree about the same text (𐐀𐐀 has no letters in both).
const lettersOf = (text: string): string[] => {
  const letters: string[] = [];
  for (const { units } of normalizedUnits(text)) {
    for (const unit of units) {
      if (isLetter(unit)) letters.push(unit);
    }
  }
  return letters;
};

export const letterKeyOf = (text: string): string => lettersOf(text).join("");

export const letterCountOf = (text: string): number => lettersOf(text).length;

export const readsBothWays = (text: string): boolean =>
  letterCountOf(text) > 0 && checkPalindrome(text).isPalindrome;
