import { describe, expect, test } from "vite-plus/test";

import { previewOf } from "@/lib/documents";
import { inkedPreview, inkedText } from "@/lib/inked-text";
import type { InkedRun } from "@/lib/inked-text";
import { letterCountOf, readsBothWays } from "@/lib/letters";

const shown = (runs: InkedRun[]) => runs.map(({ text, className }) => [text, className]);
const previewed = (text: string) =>
  inkedPreview({
    preview: previewOf(text),
    isPalindrome: readsBothWays(text),
    letterCount: letterCountOf(text),
  });

describe("inkedText", () => {
  test("paints each half and the center", () => {
    expect(shown(inkedText("never odd or even"))).toEqual([
      ["never o", "letter-first"],
      ["d", "letter-first letter-center-first"],
      ["d", "letter-second letter-center-second"],
      [" or even", "letter-second"],
    ]);
  });

  test("puts a text of several lines on one", () => {
    expect(
      inkedText("No lemon,\n\nno melon")
        .map((run) => run.text)
        .join(""),
    ).toBe("No lemon, no melon");
  });
});

describe("inkedPreview", () => {
  test("marks only the unmatched stretch and counts what is left", () => {
    const { runs, left } = previewed("level guitar level");
    expect(shown(runs)).toEqual([
      ["level ", "letter-first"],
      ["guitar", "letter-open"],
      [" level", "letter-second"],
    ]);
    expect(left).toBeGreaterThan(0);
  });

  test("a text without letters has no marks", () => {
    expect(shown(previewed("12:21").runs)).toEqual([["12:21", ""]]);
    expect(previewed("").runs).toEqual([]);
  });

  test("a cut palindrome is painted as the whole text would be", () => {
    const half = "ab".repeat(35);
    const text = `${half}c${Array.from(half).reverse().join("")}`;
    const { runs, left } = previewed(text);

    expect(runs.map((run) => run.text).join("")).toBe(previewOf(text));
    expect(shown(runs)[0]).toEqual([half, "letter-first"]);
    expect(shown(runs)[1]).toEqual(["c", "letter-first letter-center-first"]);
    expect(runs).toHaveLength(3);
    expect(left).toBe(0);
  });

  test("a palindrome cut before its center is all first half", () => {
    expect(shown(previewed("a".repeat(300)).runs)).toEqual([
      [previewOf("a".repeat(300)), "letter-first"],
    ]);
  });

  test("a cut unfinished text is all unfinished, without a count", () => {
    const text = "guitar ".repeat(30);
    expect(previewed(text)).toEqual({
      runs: [{ start: 0, text: previewOf(text), className: "letter-open" }],
      left: null,
    });
  });
});
