import { describe, expect, test } from "vite-plus/test";

import { buildDoc, testSchema } from "@/test/schema";
import { analyzeDoc } from "./doc-analysis";

describe("text and positions", () => {
  test("maps each character to its doc position", () => {
    const { text, positions } = analyzeDoc(buildDoc("aé"));

    expect(text).toBe("ae");
    expect(positions).toEqual([1, 2]);
  });

  test("separates paragraphs with unmapped newlines", () => {
    const { text, positions } = analyzeDoc(buildDoc("ab\nba"));

    expect(text).toBe("ab\nba");
    expect(positions).toEqual([1, 2, undefined, 5, 6]);
  });

  test("drops characters the normalizer removes", () => {
    // "e" + combining acute + "a": the mark has no doc position of its own
    const { text, positions } = analyzeDoc(buildDoc("e\u0301a"));

    expect(text).toBe("ea");
    expect(positions).toEqual([1, 3]);
  });

  test("keeps positions aligned when a mark opens the text", () => {
    // decomposed "éabae" normalizes to the palindrome "eabae"; without
    // alignment the center would land on the combining mark at doc
    // position 2 instead of the "b" at 4
    const { text, positions } = analyzeDoc(buildDoc("e\u0301abae"));

    expect(text).toBe("eabae");
    expect(positions).toEqual([1, 3, 4, 5, 6]);
  });

  test("only text blocks separate content", () => {
    // a wrapping block must not add a separator of its own: "ab" and "ba"
    // are two paragraphs inside one blockquote
    const doc = testSchema.node("doc", null, [
      testSchema.node("blockquote", null, [
        testSchema.node("paragraph", null, [testSchema.text("ab")]),
        testSchema.node("paragraph", null, [testSchema.text("ba")]),
      ]),
    ]);

    expect(analyzeDoc(doc).text).toBe("ab\nba");
  });
});

describe("raw", () => {
  test("keeps the original characters, blocks joined with a newline", () => {
    expect(analyzeDoc(buildDoc("A b, b a")).raw).toBe("A b, b a");
    expect(analyzeDoc(buildDoc("ab\nba")).raw).toBe("ab\nba");
    // normalization the checker applies must not touch raw
    expect(analyzeDoc(buildDoc("e\u0301a")).raw).toBe("e\u0301a");
  });
});

describe("posToIndex", () => {
  test("maps doc positions back to text indexes", () => {
    const { posToIndex } = analyzeDoc(buildDoc("ab\nba"));

    expect([...posToIndex]).toEqual([
      [1, 0],
      [2, 1],
      [5, 3],
      [6, 4],
    ]);
  });
});

describe("reading", () => {
  const letterPositions = (text: string) =>
    analyzeDoc(buildDoc(text)).reading.letters.map((letter) => letter.at);

  test("skips punctuation and separators", () => {
    expect(letterPositions("a, a!")).toEqual([1, 4]);
    expect(letterPositions("ab\nba")).toEqual([1, 2, 5, 6]);
  });

  test("counts an astral letter once at its document position", () => {
    const { text, positions, reading } = analyzeDoc(buildDoc("𐐀𐐀"));

    expect(text).toBe("𐐨𐐨");
    expect(positions).toEqual([1, undefined, 3, undefined]);
    expect(reading.letters.map((letter) => letter.at)).toEqual([1, 3]);
    expect(reading.isPalindrome).toBe(true);
  });

  test("an empty document has no letters", () => {
    expect(letterPositions("")).toEqual([]);
  });

  test("carries the verdict and the checker's gap range", () => {
    expect(analyzeDoc(buildDoc("A b, b a")).reading.isPalindrome).toBe(true);
    expect(analyzeDoc(buildDoc("hello world")).reading.gapText).toEqual([0, 10]);
  });

  test("mirrors are letter ordinals, not text indexes", () => {
    // "a, a": letters at text 0 and 3 pair; punctuation takes no ordinal
    const { reading } = analyzeDoc(buildDoc("a, a"));
    expect(reading.letters.map((letter) => letter.mirror)).toEqual([1, 0]);
    expect(reading.letters.map((letter) => letter.text)).toEqual([0, 3]);
  });
});

describe("memoization", () => {
  test("analyzing the same document twice reuses the analysis", () => {
    // documents are immutable, so both plugins analyzing the same
    // keystroke share a single pass
    const doc = buildDoc("aba");

    expect(analyzeDoc(doc)).toBe(analyzeDoc(doc));
  });

  test("a different document gets its own analysis", () => {
    expect(analyzeDoc(buildDoc("aba"))).not.toBe(analyzeDoc(buildDoc("abc")));
  });
});
