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

  test("agrees with the checker on an astral letter", () => {
    // the checker walks UTF-16 code units, so these surrogate halves are not
    // letters; the library must not call the text a palindrome on its own
    expect(checkPalindrome("𐐀𐐀").isPalindrome).toBe(true);
    expect(letterCountOf("𐐀𐐀")).toBe(0);
    expect(letterKeyOf("𐐀𐐀")).toBe("");
    expect(readsBothWays("𐐀𐐀")).toBe(false);
  });

  test("does not mistake a syllable-level palindrome for a letter palindrome", () => {
    expect(readsBothWays("가나가")).toBe(false);
    expect(readsBothWays("토마토")).toBe(false);
    expect(readsBothWays("A b, b a")).toBe(true);
  });
});
