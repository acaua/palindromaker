import { describe, expect, test } from "vite-plus/test";

import checkPalindrome from "@/lib/check-palindrome";
import { letterCountOf, letterKeyOf, readsBothWays } from "@/lib/letters";

describe("letters", () => {
  test("counts expansion letters and keeps the normalized order", () => {
    // a Hangul syllable decomposes into two or three letters for the checker
    expect(letterCountOf("가")).toBe(2);
    expect(letterCountOf("가나가")).toBe(6);
    expect(letterKeyOf("A b, b a")).toBe("abba");
  });

  test("counts an astral letter once, like the checker", () => {
    const result = checkPalindrome("𐐀𐐀");

    expect(result.isPalindrome).toBe(true);
    expect(result.center).toEqual([0, 2]);
    expect(result.mirror).toEqual([2, undefined, 0, undefined]);
    expect(letterCountOf("𐐀𐐀")).toBe(2);
    expect(letterKeyOf("𐐀𐐀")).toBe("𐐨𐐨");
    expect(readsBothWays("𐐀𐐀")).toBe(true);
  });

  test("does not mistake a syllable-level palindrome for a letter palindrome", () => {
    expect(readsBothWays("가나가")).toBe(false);
    expect(readsBothWays("토마토")).toBe(false);
    expect(readsBothWays("A b, b a")).toBe(true);
  });
});
