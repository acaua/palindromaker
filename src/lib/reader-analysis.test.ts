import { describe, expect, test } from "vite-plus/test";

import { analyzeDoc } from "@/lib/doc-analysis";
import { mirroredStretch } from "@/lib/letter-space";
import { activeOrdinal, analyzeReaderText } from "@/lib/reader-analysis";
import { buildDoc } from "@/test/schema";

const values = (raw: string) =>
  analyzeReaderText(raw)
    .lines.flatMap((line) => line.graphemes)
    .map((grapheme) => grapheme.value);

const byValue = (raw: string, value: string) =>
  analyzeReaderText(raw)
    .lines.flatMap((line) => line.graphemes)
    .filter((grapheme) => grapheme.value === value);

describe("analyzeReaderText", () => {
  test("pairs an even palindrome and marks the center halves", () => {
    const analysis = analyzeReaderText("A b, b a");

    expect(analysis.isPalindrome).toBe(true);
    expect(analysis.hasLetters).toBe(true);
    // outermost pair first, center pair last; graphemes are the flat reading
    // indexes (A=0, b=2, b=5, a=7), so the pairs are (0,7) then (2,5)
    expect(analysis.steps.map((step) => step.center)).toEqual([false, true]);
    // an even palindrome has no lone center: the innermost step is a pair
    expect(analysis.steps.map((step) => step.loneCenter)).toEqual([false, false]);
    expect(analysis.steps[0].graphemes).toEqual([0, 7]);
    expect(analysis.steps[1].graphemes).toEqual([2, 5]);

    const center = byValue("A b, b a", "b").filter((grapheme) => grapheme.role.center);
    expect(center.map((grapheme) => grapheme.role.center)).toEqual(["left", "right"]);
  });

  test("a lone odd center is its own mirror and marks both halves", () => {
    const analysis = analyzeReaderText("abcba");

    // three steps: (a,a), (b,b), then the lone c in the middle
    expect(analysis.steps.map((step) => step.graphemes)).toEqual([[0, 4], [1, 3], [2]]);
    expect(analysis.steps.at(-1)?.center).toBe(true);
    expect(analysis.steps.at(-1)?.loneCenter).toBe(true);
    expect(analysis.steps.map((step) => step.loneCenter)).toEqual([false, false, true]);
    const center = byValue("abcba", "c")[0];
    expect(center.role.center).toBe("both");
  });

  test("keeps empty and multiline paragraphs and pairs across them", () => {
    const analysis = analyzeReaderText("A b\n\nb a");

    expect(analysis.lines.map((line) => line.graphemes.length)).toEqual([3, 0, 3]);
    // the separators are not letters and take no part
    expect(analysis.isPalindrome).toBe(true);
    expect(analysis.steps).toHaveLength(2);
  });

  test("a line break keeps the words on either side apart", () => {
    // the first word is "ab", not "abc"
    const { reading, normalized } = analyzeReaderText("ab\ncba");
    expect(normalized).toBe("ab\ncba");
    expect(mirroredStretch(reading, normalized, 0)).toEqual({ first: [0, 1], second: [3, 4] });
  });

  test("finds the letter a step was chosen on, in either half", () => {
    const analysis = analyzeReaderText("A b, b a");
    const [outer, inner] = analysis.steps;
    const ordinals = (step: number, graphemes: number[]) =>
      graphemes.map((pivot) => activeOrdinal(analysis, { step, pivot }));
    expect(ordinals(0, outer.graphemes)).toEqual([0, 3]);
    expect(ordinals(1, inner.graphemes)).toEqual([1, 2]);

    // a lone center is one letter
    const odd = analyzeReaderText("aba");
    expect(activeOrdinal(odd, { step: 1, pivot: 1 })).toBe(1);
  });

  test("reads accents like the checker: precomposed and decomposed agree", () => {
    const precomposed = analyzeReaderText("A grama é amarga");
    const decomposed = analyzeReaderText("A grama e\u0301 amarga");

    expect(precomposed.isPalindrome).toBe(true);
    expect(decomposed.isPalindrome).toBe(true);
    // a combining mark adds no grapheme: the two spellings produce the same steps
    expect(decomposed.steps).toEqual(precomposed.steps);
  });

  test("preserves astral and ZWJ emoji as single graphemes", () => {
    const family = "👨‍👩‍👧";
    const raw = `${family}abba${family}`;

    expect(values(raw)).toEqual([family, "a", "b", "b", "a", family]);
    expect(analyzeReaderText(raw).isPalindrome).toBe(true);
    // emoji carry no letters
    expect(analyzeReaderText(raw).steps[0].graphemes).toEqual([1, 4]);
  });

  test("treats an astral letter as one grapheme and one letter", () => {
    const analysis = analyzeReaderText("𐐀𐐀");

    expect(values("𐐀𐐀")).toEqual(["𐐀", "𐐀"]);
    expect(analysis.hasLetters).toBe(true);
    expect(analysis.isPalindrome).toBe(true);
    expect(analysis.steps.map((step) => step.graphemes)).toEqual([[0, 1]]);
    expect(analysis.pairCount).toBe(1);
  });

  test("a non-palindrome gets no steps and a gap over the disagreeing span", () => {
    const analysis = analyzeReaderText("hello world");

    expect(analysis.isPalindrome).toBe(false);
    expect(analysis.steps).toEqual([]);
    // "h" through "d" are all unpaired
    expect(analysis.lines[0].graphemes.every((grapheme) => grapheme.role.gap)).toBe(true);
  });

  test("the matched ends around a gap keep their inks but are no center", () => {
    const analysis = analyzeReaderText("abca");

    expect(analysis.isPalindrome).toBe(false);
    expect(analysis.steps).toEqual([]);
    expect(byValue("abca", "a").map(({ role }) => role)).toEqual([
      { ink: "first" },
      { ink: "second" },
    ]);
    expect(byValue("abca", "b")[0].role.gap).toBe(true);
  });

  test("punctuation-only and empty text have no letters", () => {
    for (const raw of ["", "!!!", "   "]) {
      const analysis = analyzeReaderText(raw);
      expect(analysis.hasLetters).toBe(false);
      expect(analysis.steps).toEqual([]);
    }
  });
});

describe("agreement with the editor's reading", () => {
  const texts = [
    "A man, a plan, a canal: Panama",
    "roma é amor",
    "abcba",
    "abca",
    "a, a!",
    "hello world",
    "",
    "!!!",
    "👨‍👩‍👧abba👨‍👩‍👧",
    "e\u0301abae",
    "𐐀𐐀",
  ];

  test.each(texts)("the reader and the editor agree on %j", (text) => {
    const doc = analyzeDoc(buildDoc(text));
    const reader = analyzeReaderText(text);

    // both surfaces now derive their reading from the same letter space, so
    // only the coordinate differs (a grapheme vs a document position)
    expect(reader.isPalindrome).toBe(doc.reading.isPalindrome);
    expect(reader.hasLetters).toBe(doc.reading.letters.length > 0);

    if (!reader.isPalindrome) {
      expect(reader.steps).toEqual([]);
      expect(reader.pairCount).toBe(0);
      return;
    }
    const paired = doc.reading.letters.filter(
      (letter) => letter.mirror !== undefined && letter.mirror >= letter.ordinal,
    );
    const pairs = paired.filter((letter) => letter.mirror !== letter.ordinal);
    expect(reader.steps).toHaveLength(paired.length);
    expect(reader.pairCount).toBe(pairs.length);
  });

  test("inks the halves, punctuation included, and none of the gap", () => {
    const inks = (raw: string) =>
      analyzeReaderText(raw)
        .lines.flatMap((line) => line.graphemes)
        .map((grapheme) => grapheme.role.ink?.[0] ?? "-")
        .join("");

    // the second half starts at the second center letter
    expect(inks("A b, b a!")).toBe("fffffssss");
    // or right after a lone center
    expect(inks("ab.c.ba")).toBe("ffffsss");
    expect(inks("a, xy, a.")).toBe("fff--ssss");
    expect(inks("?!")).toBe("--");
  });

  test("names the clash as written, and gives a broken text no center", () => {
    const analysis = analyzeReaderText("nEver Evan");

    expect(analysis.clash).toEqual(["E", "a"]);
    const roles = analysis.lines.flatMap((line) => line.graphemes).map(({ role }) => role);
    expect(roles.filter((role) => role.clash)).toHaveLength(2);
    expect(roles.some((role) => role.center)).toBe(false);
    expect(analyzeReaderText("abba").clash).toBeUndefined();
  });
});
