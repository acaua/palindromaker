import checkPalindrome, { isLetter, normalizeText } from "@/lib/check-palindrome";

// The shared reading helpers: a palindrome's identity for dedupe, its letter
// count, and whether the text reads both ways. Text-only, so every store can
// use them without TipTap.
export const letterKeyOf = (text: string): string =>
  Array.from(normalizeText(text)).filter(isLetter).join("");

export const letterCountOf = (text: string): number =>
  Array.from(normalizeText(text)).filter(isLetter).length;

export const readsBothWays = (text: string): boolean =>
  letterCountOf(text) > 0 && checkPalindrome(text).isPalindrome;
