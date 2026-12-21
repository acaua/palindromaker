import { describe, expect, test } from "vite-plus/test";

import { normalizeText } from "@/lib/check-palindrome";
import { buildLetterSpace } from "@/lib/letter-space";
import { MAX_COUNTED_GAP, lettersLeft } from "@/lib/letters-left";

const left = (text: string) => {
  const normalized = normalizeText(text);
  return lettersLeft(
    normalized,
    buildLetterSpace(normalized, (index) => index),
  );
};

// the definition, spelled out: the slow recursion the table replaces
const slow = (text: string): number =>
  text.length < 2
    ? 0
    : text[0] === text.at(-1)
      ? slow(text.slice(1, -1))
      : 1 + Math.min(slow(text.slice(1)), slow(text.slice(0, -1)));

describe("lettersLeft", () => {
  test("counts what is missing, not everything after the first mismatch", () => {
    expect(left("never odd or")).toBe(4);
    expect(left("never odd or eve")).toBe(1);
    expect(left("never odd or even")).toBe(0);
  });

  test("a finished or empty text has nothing left", () => {
    expect(left("")).toBe(0);
    expect(left("a")).toBe(0);
    expect(left("A b, b a")).toBe(0);
  });

  test("ignores case, accents and punctuation, and counts astral letters once", () => {
    expect(left("É, e!")).toBe(0);
    expect(left("𐐀x𐐁")).toBe(2);
  });

  test("agrees with the definition on every short text", () => {
    for (let n = 0; n < 3 ** 7; n++) {
      const text = n.toString(3).replace(/\d/g, (digit) => "abc"[Number(digit)]);
      expect(left(text), text).toBe(slow(text));
    }
  });

  test("gives up on a gap too long to count, but not on a long finished text", () => {
    expect(left("a" + "b".repeat(MAX_COUNTED_GAP - 1))).toBe(1);
    expect(left("a" + "b".repeat(MAX_COUNTED_GAP))).toBeNull();
    expect(left("a".repeat(5000))).toBe(0);
  });
});
