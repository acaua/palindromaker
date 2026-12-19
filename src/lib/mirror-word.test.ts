import { describe, expect, test } from "vite-plus/test";

import { normalizeText } from "./check-palindrome";
import { mirrorWord, mirrorsItself } from "./mirror-word";

describe("mirrorWord", () => {
  test("reverses the word keeping accents in place", () => {
    expect(mirrorWord("casa")).toBe("asac");
    expect(mirrorWord("lápis")).toBe("sipál");
    expect(mirrorWord("ábaco")).toBe("ocabá");
  });

  test("reverses a palindrome to itself", () => {
    expect(mirrorWord("arara")).toBe("arara");
  });

  test("keeps astral and combining-mark graphemes whole", () => {
    // the module's reason to exist: a plain code-unit split would cut
    // these into unpaired surrogate and mark halves
    expect(mirrorWord("a😀b")).toBe("b😀a");
    expect(mirrorWord("cafe\u0301")).toBe("e\u0301fac");
  });

  test("reverses the normalized letters when graphemes expand into several", () => {
    // a Hangul syllable normalizes into three jamo letters. Reversing the
    // syllable as one grapheme does not reverse those letters, so the
    // mirror must fall back to the reversed letter sequence.
    expect(normalizeText(mirrorWord("한"))).toBe("ᆫᅡᄒ");
    expect(normalizeText(mirrorWord("가나"))).toBe("ᅡ나ᄀ");
  });
});

describe("mirrorsItself", () => {
  test("is true when a word is its own mirror", () => {
    expect(mirrorsItself("arara")).toBe(true);
    expect(mirrorsItself("ARARA")).toBe(true);
  });

  test("is false when the mirror differs", () => {
    expect(mirrorsItself("casa")).toBe(false);
  });

  test("checks normalized letters, not graphemes, for expanding scripts", () => {
    // 한 reads as 한, whose reverse is ᆫᅡᄒ — not a palindrome even though
    // reversing its single grapheme returns the same syllable
    expect(mirrorsItself("한")).toBe(false);
    expect(mirrorsItself("가나")).toBe(false);
  });
});
