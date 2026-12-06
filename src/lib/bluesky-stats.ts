import checkPalindrome, { isLetter } from "@/lib/check-palindrome";
import type { SurfacePost } from "@/lib/bluesky-surface";

export interface PalindromeStats {
  // palindromes among the posts the surface listed
  count: number;
  // the longest of them in letter space, or null when there are none
  longest: string | null;
}

// Letters, not characters: the checker ignores spaces, punctuation and
// accents, so a palindrome with punctuation is not "longer" than it reads.
const letterCount = (text: string): number => {
  let count = 0;
  for (const char of checkPalindrome(text).normalizedText) {
    if (isLetter(char)) count += 1;
  }
  return count;
};

export const palindromeStats = (items: readonly SurfacePost[]): PalindromeStats => {
  let count = 0;
  let longest: string | null = null;
  let longestLetters = -1;

  for (const item of items) {
    const palindrome = item.view.palindrome;
    if (palindrome === null) continue;
    count += 1;
    const letters = letterCount(palindrome);
    // first one wins a tie, so the answer is stable for the same list
    if (letters > longestLetters) {
      longest = palindrome;
      longestLetters = letters;
    }
  }

  return { count, longest };
};
