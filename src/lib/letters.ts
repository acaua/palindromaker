import checkPalindrome, { isLetter, normalizeText } from "@/lib/check-palindrome";

// The shared reading helpers: a palindrome's identity for dedupe, its letter
// count, and whether the text reads both ways. Text-only, so every store can
// use them without TipTap.
//
// Letters are the checker's own view: normalize the text and keep its code
// points. An astral letter is one letter here, matching the code-point-aware
// checker and the editor/reader walks.
const lettersOf = (text: string): string[] => Array.from(normalizeText(text)).filter(isLetter);

export const letterKeyOf = (text: string): string => lettersOf(text).join("");

export const letterCountOf = (text: string): number => lettersOf(text).length;

export const readsBothWays = (text: string): boolean =>
  letterCountOf(text) > 0 && checkPalindrome(text).isPalindrome;
