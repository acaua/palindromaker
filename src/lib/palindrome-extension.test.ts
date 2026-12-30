import { describe, expect, test } from "vite-plus/test";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import type { DecorationSet } from "@tiptap/pm/view";

import { buildDoc } from "@/test/schema";
import { analyzeDoc } from "./doc-analysis";
import { createPalindromePlugin, palindromePluginKey } from "./palindrome-extension";

const createState = (text: string) =>
  EditorState.create({
    doc: buildDoc(text),
    plugins: [createPalindromePlugin()],
  });

const caretAt = (text: string, pos: number) => {
  const base = createState(text);
  return base.apply(base.tr.setSelection(TextSelection.create(base.doc, pos)));
};

const marksOf = (state: EditorState) =>
  decorationSummaries(palindromePluginKey.getState(state)!.decorations);

const FIRST_PIVOT = "letter-first letter-tint-first letter-pivot";
const FIRST_MIRROR = "letter-first letter-tint-first letter-mirror";
const SECOND_PIVOT = "letter-second letter-tint-second letter-pivot";
const SECOND_MIRROR = "letter-second letter-tint-second letter-mirror";

// Decoration.type holds the attrs but is not part of the public typings
const decorationSummaries = (set: DecorationSet) =>
  set.find().map((deco) => {
    const type = (
      deco as unknown as {
        type: { attrs: { class?: string } };
      }
    ).type;
    return {
      from: deco.from,
      to: deco.to,
      class: type.attrs.class ?? "",
    };
  });

describe("palindrome plugin", () => {
  test("reports whether the document holds any letters", () => {
    expect(palindromePluginKey.getState(createState("aba"))?.analysis.reading.letters).toHaveLength(
      3,
    );
    // the toolbar shows "Start typing" until a letter shows up
    expect(palindromePluginKey.getState(createState(""))?.analysis.reading.letters).toHaveLength(0);
    expect(
      palindromePluginKey.getState(createState("!?, 12"))?.analysis.reading.letters,
    ).toHaveLength(0);
  });

  test("inks each half as one range and blocks out the center", () => {
    // "a, bb, a": the comma goes with its half, up to the second center letter
    expect(marksOf(createState("a, bb, a"))).toEqual(
      expect.arrayContaining([
        { from: 0, to: 5, class: "letter-first" },
        { from: 5, to: 10, class: "letter-second" },
        { from: 4, to: 5, class: "letter-center-first" },
        { from: 5, to: 6, class: "letter-center-second" },
      ]),
    );
  });

  test("a lone center is one block and belongs to the first half", () => {
    expect(marksOf(createState("abcba"))).toEqual(
      expect.arrayContaining([
        { from: 0, to: 4, class: "letter-first" },
        { from: 4, to: 7, class: "letter-second" },
        { from: 3, to: 4, class: "letter-center-first" },
      ]),
    );
  });

  test("an unfinished text inks the matched ends and has no center", () => {
    const marks = marksOf(caretAt("abxca", 4));
    expect(marks).toHaveLength(3);
    expect(marks).toEqual(
      expect.arrayContaining([
        { from: 0, to: 2, class: "letter-first" },
        { from: 2, to: 5, class: "letter-open" },
        { from: 5, to: 7, class: "letter-second" },
      ]),
    );
  });

  test("marks the gap that breaks the palindrome", () => {
    const pluginState = palindromePluginKey.getState(createState("abc a"));

    expect(pluginState?.analysis.reading.isPalindrome).toBe(false);
    const gap = decorationSummaries(pluginState!.decorations).find((deco) =>
      deco.class.includes("letter-open"),
    );
    // the gap covers "bc" between the outer "a" pair, stopping at the
    // last unpaired letter rather than running into the trailing space
    expect(gap?.from).toBe(2);
    expect(gap?.to).toBe(4);
  });

  test("marks the gap even when no letters pair up", () => {
    const pluginState = palindromePluginKey.getState(createState("hello world"));

    expect(pluginState?.analysis.reading.isPalindrome).toBe(false);
    const summaries = decorationSummaries(pluginState!.decorations);
    // nothing matched, so there is no center: the whole text is the gap
    expect(summaries.filter((deco) => deco.class.includes("center"))).toEqual([]);
    expect(summaries).toContainEqual({ from: 1, to: 12, class: "letter-open" });
  });

  test("marks the gap across paragraphs", () => {
    const pluginState = palindromePluginKey.getState(createState("ab\ncd"));

    const gap = decorationSummaries(pluginState!.decorations).find((deco) =>
      deco.class.includes("letter-open"),
    );
    // "a" and "d" disagree: the gap spans the block separator
    expect(gap).toEqual({ from: 1, to: 7, class: "letter-open" });
  });

  test("keeps the gap when a source character decomposes past the end", () => {
    // "각" normalizes to three letters but only the first keeps a position;
    // the gap end must be found by scanning the checker's range inward
    const pluginState = palindromePluginKey.getState(createState("a각"));

    const gap = decorationSummaries(pluginState!.decorations).find((deco) =>
      deco.class.includes("letter-open"),
    );
    expect(gap).toEqual({ from: 1, to: 3, class: "letter-open" });
  });

  test("covers a whole astral center character, never half a surrogate pair", () => {
    // "𐐀𐐁𐐀": each astral letter takes two UTF-16 units, so the center 𐐁
    // runs from doc position 3 to 5
    const pluginState = palindromePluginKey.getState(createState("𐐀𐐁𐐀"));

    expect(pluginState?.analysis.reading.isPalindrome).toBe(true);
    const center = decorationSummaries(pluginState!.decorations).find((deco) =>
      deco.class.includes("center"),
    );
    expect(center).toEqual({ from: 3, to: 5, class: "letter-center-first" });
  });

  test("highlights the full astral letter before the caret and its mirror", () => {
    expect(marksOf(caretAt("𐐀a𐐀", 6))).toEqual(
      expect.arrayContaining([
        { from: 4, to: 6, class: SECOND_PIVOT },
        { from: 1, to: 3, class: FIRST_MIRROR },
      ]),
    );
  });

  test("gap decorations start and end on whole astral letters", () => {
    const pluginState = palindromePluginKey.getState(createState("𐐀x𐐁"));

    const gap = decorationSummaries(pluginState!.decorations).find((deco) =>
      deco.class.includes("letter-open"),
    );
    // the gap covers the first 𐐀 (1-3), x (3-4), and the second 𐐁 (4-6)
    expect(gap).toEqual({ from: 1, to: 6, class: "letter-open" });
  });

  test("the caret's letter is the one before it", () => {
    // at the end of the text, the letter just typed
    expect(marksOf(caretAt("abcba", 6))).toEqual(
      expect.arrayContaining([
        { from: 5, to: 6, class: SECOND_PIVOT },
        { from: 1, to: 2, class: FIRST_MIRROR },
      ]),
    );
  });

  test("with no letter before it, the caret's letter is the one after", () => {
    const expected = expect.arrayContaining([
      { from: 1, to: 2, class: FIRST_PIVOT },
      { from: 5, to: 6, class: SECOND_MIRROR },
    ]);
    expect(marksOf(caretAt("abcba", 1))).toEqual(expected);
    // a space is not a letter
    expect(marksOf(caretAt("a b a", 5))).toEqual(
      expect.arrayContaining([{ from: 5, to: 6, class: SECOND_PIVOT }]),
    );
  });

  test("between two non-letters the caret has no letter", () => {
    expect(marksOf(caretAt("a, , a", 4)).filter((deco) => /pivot|mirror/.test(deco.class))).toEqual(
      [],
    );
  });

  test("a combining mark belongs to the letter before the caret", () => {
    // "e" + U+0301, then the caret
    expect(marksOf(caretAt("e\u0301be", 3))).toEqual(
      expect.arrayContaining([
        { from: 1, to: 3, class: FIRST_PIVOT },
        { from: 4, to: 5, class: SECOND_MIRROR },
      ]),
    );
  });

  test("the center gives way to tints while the caret touches it", () => {
    // between the pair
    const pair = marksOf(caretAt("abba", 3));
    expect(pair.filter((deco) => deco.class.includes("center"))).toEqual([]);
    expect(pair).toEqual(
      expect.arrayContaining([
        { from: 2, to: 3, class: FIRST_PIVOT },
        { from: 3, to: 4, class: SECOND_MIRROR },
      ]),
    );
    // a lone center is its own mirror
    const lone = marksOf(caretAt("aba", 3));
    expect(lone.filter((deco) => deco.class.includes("center"))).toEqual([]);
    expect(lone).toEqual(expect.arrayContaining([{ from: 2, to: 3, class: FIRST_PIVOT }]));
    // and comes back when the caret leaves
    expect(marksOf(caretAt("aba", 4)).some((deco) => deco.class.includes("center"))).toBe(true);
  });
});

describe("analysis caching", () => {
  test("the analysis is shared with other readers of the document", () => {
    const state = createState("aba");

    // mirror editing analyzes the same document on the same keystroke;
    // memoization in doc-analysis keeps that a single pass
    expect(palindromePluginKey.getState(state)?.analysis).toBe(analyzeDoc(state.doc));
  });

  test("selection-only transactions reuse the analysis", () => {
    const base = createState("aba");
    const before = palindromePluginKey.getState(base);

    const moved = base.apply(base.tr.setSelection(TextSelection.create(base.doc, 4)));
    const after = palindromePluginKey.getState(moved);

    expect(after?.analysis).toBe(before?.analysis);
    // the caret highlight still follows the new selection
    expect(decorationSummaries(after!.decorations)).toEqual(
      expect.arrayContaining([{ from: 1, to: 2, class: FIRST_MIRROR }]),
    );
  });

  test("meta-only transactions keep the plugin state untouched", () => {
    const base = createState("aba");
    const before = palindromePluginKey.getState(base);

    const after = base.apply(base.tr.setMeta("unrelated", true));

    expect(palindromePluginKey.getState(after)).toBe(before);
  });

  test("doc changes recompute the analysis", () => {
    const base = createState("aba");
    const before = palindromePluginKey.getState(base);

    const typed = base.apply(base.tr.insertText("x", 4));
    const after = palindromePluginKey.getState(typed);

    expect(after?.analysis).not.toBe(before?.analysis);
    expect(after?.analysis.reading.isPalindrome).toBe(false);
  });
});
