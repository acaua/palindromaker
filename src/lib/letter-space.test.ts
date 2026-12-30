import { describe, expect, test } from "vite-plus/test";

import { normalizedUnits } from "@/lib/check-palindrome";
import { buildLetterSpace, centerHalves, mirroredStretch } from "@/lib/letter-space";

// the coordinate map a caller supplies: document positions (with holes for
// block separators and normalization expansions) or graphemes
const positions = (map: Record<number, number>) => (index: number) => map[index];

describe("buildLetterSpace", () => {
  test("counts in letter space, skipping punctuation", () => {
    // "a, a" -> letters at text 0 and 3
    const space = buildLetterSpace("a, a", positions({ 0: 1, 3: 4 }));

    expect(space.letters.map((letter) => letter.ordinal)).toEqual([0, 1]);
    expect(space.letters.map((letter) => letter.text)).toEqual([0, 3]);
    expect(space.letters.map((letter) => letter.at)).toEqual([1, 4]);
    expect(space.letters.map((letter) => letter.mirror)).toEqual([1, 0]);
    expect(space.isPalindrome).toBe(true);
  });

  test("Center and Gap are letter ordinals, and gapText keeps the checker's range", () => {
    const center = buildLetterSpace("A b, b a", (index) => index + 1);
    // the innermost matching pair is the middle "b"s: ordinals 1 and 2
    expect(center.center).toEqual([1, 2]);
    expect(center.gap).toBeUndefined();

    const gap = buildLetterSpace("hello world", (index) => index + 1);
    expect(gap.isPalindrome).toBe(false);
    expect(gap.center).toBeUndefined();
    // the gap letters are the outermost disagreeing pair ("h" ... "d"),
    // while gapText covers the text range the reader paints
    expect(gap.gap).toEqual([0, 9]);
    expect(gap.gapText).toEqual([0, 10]);
  });

  test("a letter without a coordinate keeps its ordinal", () => {
    // one source character can normalize into two letters — a Hangul
    // syllable does ("가" expands to "ᄀ" + "ᅡ") — and only the first keeps
    // a document position; the map simulates that for the text "a가a"
    const space = buildLetterSpace("a가a", positions({ 0: 1, 1: 2, 3: 3 }));

    expect(space.letters.map((letter) => letter.at)).toEqual([1, 2, undefined, 3]);
    expect(space.letters.map((letter) => letter.mirror)).toEqual([3, undefined, undefined, 0]);
  });

  test("keeps astral text indexes and letter ordinals", () => {
    const space = buildLetterSpace("𐐀𐐀", positions({ 0: 1, 2: 3 }));

    expect(space.letters.map((letter) => letter.text)).toEqual([0, 2]);
    expect(space.letters.map((letter) => letter.at)).toEqual([1, 3]);
    expect(space.letters.map((letter) => letter.mirror)).toEqual([1, 0]);
    expect(space.center).toEqual([0, 1]);
    expect(space.ordinalAt[0]).toBe(0);
    expect(space.ordinalAt[2]).toBe(1);
    expect(space.ordinalAt[1]).toBeUndefined();
  });

  test("an empty reading has nothing to pair", () => {
    const space = buildLetterSpace("", () => undefined);

    expect(space.letters).toEqual([]);
    expect(space.center).toBeUndefined();
    expect(space.gap).toBeUndefined();
    expect(space.gapText).toBeUndefined();
    expect(space.isPalindrome).toBe(true);
  });

  test("textAt and ordinalAt are inverse maps for letters", () => {
    const space = buildLetterSpace("a, a", positions({ 0: 1, 3: 4 }));

    for (const letter of space.letters) {
      expect(space.ordinalAt[letter.text]).toBe(letter.ordinal);
      expect(space.textAt[letter.ordinal]).toBe(letter.text);
    }
  });
});

describe("centerHalves", () => {
  test("a lone center is both halves at once", () => {
    expect(centerHalves([2, 2])).toEqual({ start: "both", end: "both" });
  });

  test("a center pair is a left and a right", () => {
    expect(centerHalves([1, 4])).toEqual({ start: "left", end: "right" });
  });

  test("no center has no halves", () => {
    expect(centerHalves(undefined)).toBeUndefined();
  });
});

describe("mirroredStretch", () => {
  // the two runs as the letters they hold, for the letter at `ordinal`
  const stretch = (source: string, ordinal: number) => {
    const text = [...normalizedUnits(source)].flatMap(({ units }) => units).join("");
    const space = buildLetterSpace(text, (index) => index);
    const found = mirroredStretch(space, text, ordinal);
    const run = ([from, to]: [number, number]) =>
      space.letters
        .slice(from, to + 1)
        .map((letter) => String.fromCodePoint(text.codePointAt(letter.text)!))
        .join("");
    return found && [run(found.first), run(found.second)];
  };

  test("a word joins the letters that mirror it, across word boundaries", () => {
    expect(stretch("Never odd or even", 2)).toEqual(["never", "reven"]);
    // the same pair from the other side, whose word is "even"
    expect(stretch("Never odd or even", 12)).toEqual(["neve", "even"]);
  });

  test("a word across the center is cut there", () => {
    expect(stretch("Never odd or even", 6)).toEqual(["od", "do"]);
    expect(stretch("Never odd or even", 7)).toEqual(["d", "d"]);
    expect(stretch("abba", 0)).toEqual(["ab", "ba"]);
    expect(stretch("level", 0)).toEqual(["le", "el"]);
    expect(stretch("level", 4)).toEqual(["le", "el"]);
  });

  test("a lone center, or no letter at all, has none", () => {
    expect(stretch("level", 2)).toBeNull();
    expect(stretch("a", 0)).toBeNull();
    expect(stretch("", 0)).toBeNull();
  });

  test("unfinished text joins only words whose every letter has a mirror", () => {
    expect(stretch("Never odd xx or even", 0)).toEqual(["never", "reven"]);
    expect(stretch("Never odd xx or even", 5)).toBeNull();
    expect(stretch("hello world", 0)).toBeNull();
  });

  test("accents and astral letters count as the letters they are", () => {
    expect(stretch("Ésope reste ici et se repose", 0)).toEqual(["esope", "epose"]);
    expect(stretch("été", 0)).toEqual(["e", "e"]);
    expect(stretch("𐐨𐐩 𐐩𐐨", 0)).toEqual(["𐐨𐐩", "𐐩𐐨"]);
  });

  test("anything that is not a letter ends a word", () => {
    expect(stretch("ab'c c ba", 0)).toEqual(["ab", "ba"]);
    expect(stretch("ab\nba", 1)).toEqual(["ab", "ba"]);
  });
});
