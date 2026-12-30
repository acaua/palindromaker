import { describe, expect, test } from "vite-plus/test";

import type { FacetRange } from "@/lib/annotated-text";
import { MIN_PALINDROME_LETTERS, extractPalindrome } from "@/lib/palindrome-extract";

const encoder = new TextEncoder();

// the facet range for the first occurrence of `needle` in `text`, in the
// UTF-8 byte offsets Bluesky uses
const rangeOf = (text: string, needle: string): FacetRange => {
  const index = text.indexOf(needle);
  const byteStart = encoder.encode(text.slice(0, index)).length;
  return { byteStart, byteEnd: byteStart + encoder.encode(needle).length };
};

describe("extractPalindrome", () => {
  test("keeps a whole palindrome, trailing punctuation included", () => {
    expect(extractPalindrome("A man, a plan, a canal: Panama!")).toBe(
      "A man, a plan, a canal: Panama!",
    );
  });

  test("finds the palindrome inside a caption and hashtags", () => {
    const text = "My palindrome: A man, a plan, a canal: Panama! #palindrome";
    const tag = rangeOf(text, "#palindrome");
    const result = extractPalindrome(text, [tag]);
    expect(result).toBe("A man, a plan, a canal: Panama!");
    expect(result).not.toContain("My palindrome");
    expect(result).not.toContain("#palindrome");
  });

  test("ignores an attribution after an embedded palindrome", () => {
    const text = '"Never odd or even", says Ana. #palindrome';
    expect(extractPalindrome(text, [rangeOf(text, "#palindrome")])).toBe('"Never odd or even",');
  });

  test("keeps hugging marks, and trailing closing marks across a space", () => {
    expect(extractPalindrome('"abc cba"')).toBe('"abc cba"');
    expect(extractPalindrome("(abc cba)")).toBe("(abc cba)");
    expect(extractPalindrome("abc cba ?")).toBe("abc cba ?");
    expect(extractPalindrome("abc cba   ...")).toBe("abc cba   ...");
    // a closer with no opener is not part of the palindrome
    expect(extractPalindrome("abc cba)")).toBe("abc cba");
  });

  test("never absorbs an opening construct, crosses one line but not a blank", () => {
    expect(extractPalindrome("abc cba (revisão)")).toBe("abc cba");
    expect(extractPalindrome('abc cba "next"')).toBe("abc cba");
    expect(extractPalindrome("abc cba\n?")).toBe("abc cba\n?");
    expect(extractPalindrome("abc cba\n\n#tag")).toBe("abc cba");
  });

  test("ignores bare hashtags and mentions, even without facets", () => {
    expect(extractPalindrome("abc cba#tag")).toBe("abc cba");
    expect(extractPalindrome("abc cba @user.bsky.social")).toBe("abc cba");
    // an unfaceted tag inside the text cannot join the palindrome either
    expect(extractPalindrome("aba #tag aba") ?? "").not.toContain("#");
    expect(extractPalindrome("abc cba/https://example.com")).toBe("abc cba");
    expect(extractPalindrome("abc cba🎉")).toBe("abc cba");
  });

  test("accented letters before a facet do not shift the annotation", () => {
    const text = "Élu par cette crapule #palindrome";
    expect(extractPalindrome(text, [rangeOf(text, "#palindrome")])).toBe("Élu par cette crapule");
  });

  test("handles even-length palindromes across punctuation", () => {
    expect(extractPalindrome("ab, ba")).toBe("ab, ba");
  });

  test("compares Hangul by its normalized letters, not one chunk per syllable", () => {
    // syllable-level palindromes (가나가, 토마토) are not letter palindromes:
    // the checker decomposes each syllable, so the card must not badge them
    expect(extractPalindrome("가나가")).toBeNull();
    expect(extractPalindrome("토마토")).toBeNull();
    // conjoining Jamo are ordinary letters and this run really is symmetric
    expect(extractPalindrome("가ᄀ")).toBe("가ᄀ");
    // a Latin palindrome beside Hangul still extracts, and its slice is
    // exactly what the reader will check
    expect(extractPalindrome("가나가 level")).toBe("level");
  });

  test("a hashtag splits the text whether or not it is a facet", () => {
    const text = "abc #zzz cba";
    expect(extractPalindrome(text, [rangeOf(text, "#zzz")])).toBeNull();
    // a bare tag is excluded the same way, so the letters still do not join
    expect(extractPalindrome(text)).toBeNull();
  });

  test("keeps the longest and, on ties, the earliest", () => {
    expect(extractPalindrome("ovo and ana")).toBe("ovo");
  });

  test("rejects palindromes shorter than the minimum", () => {
    expect(extractPalindrome("spoon")).toBeNull();
    expect(extractPalindrome("ana")).not.toBeNull();
    expect(MIN_PALINDROME_LETTERS).toBe(3);
  });

  test("ignores a mirror that is only part of a word", () => {
    expect(extractPalindrome("Palindrome spelled backwards")).toBeNull();
    expect(extractPalindrome("an elephant")).toBeNull();
    expect(extractPalindrome("a data set")).toBeNull();
    expect(extractPalindrome("level2go")).toBeNull();
    // a shorter one made of whole words wins over a longer chance one
    expect(extractPalindrome("Noon, unreferred")).toBe("Noon,");
  });

  test("an apostrophe or an accent does not hide a word's edge", () => {
    expect(extractPalindrome("l’ala")).toBe("’ala");
    expect(extractPalindrome("dad's")).toBe("dad'");
    // decomposed: the accent is a character of its own after the last letter
    expect(extractPalindrome("Ébe\u0301 dort")).toBe("Ébe\u0301");
  });

  test("finds a palindrome in a script written without spaces", () => {
    expect(extractPalindrome("これはたけやぶやけたです")).toBe("たけやぶやけた");
  });

  test("keeps an astral-letter palindrome", () => {
    expect(extractPalindrome("𐐀𐐀𐐀")).toBe("𐐀𐐀𐐀");
  });

  test("a real post extracts exactly the palindrome, tag excluded", () => {
    // silvazuao.bsky.social/app.bsky.feed.post/3l6qczq56ab23
    const text = [
      "inicialmente escrevi um palíndromo bonitinho mas tava muito comprido pra adaptar. então eu encurtei. mas segue o original",
      "",
      "a potra torta",
      "ai de potro:",
      "o treco torto,",
      "alerta aceso.",
      "se cá atrela:",
      "- ó, troto certo!",
      "ortopedia a trotar",
      "topa?",
      "",
      "#palíndromo",
    ].join("\n");

    const result = extractPalindrome(text, [rangeOf(text, "#palíndromo")]);

    const expected = [
      "a potra torta",
      "ai de potro:",
      "o treco torto,",
      "alerta aceso.",
      "se cá atrela:",
      "- ó, troto certo!",
      "ortopedia a trotar",
      "topa?",
    ].join("\n");
    expect(result).toBe(expected);
  });
});
