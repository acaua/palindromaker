import { describe, expect, test } from "vite-plus/test";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import type { DecorationSet } from "@tiptap/pm/view";

import { OPEN_GAP_CLASSES, MIRROR_CLASSES, PIVOT_CLASSES } from "@/lib/letter-palette";
import { buildDoc } from "@/test/schema";
import { analyzeDoc } from "./doc-analysis";
import { createPalindromePlugin, palindromePluginKey } from "./palindrome-extension";

const createState = (text: string) =>
  EditorState.create({
    doc: buildDoc(text),
    plugins: [createPalindromePlugin()],
  });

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

  test("marks the center characters of a palindrome", () => {
    const pluginState = palindromePluginKey.getState(createState("aba"));

    expect(pluginState?.analysis.reading.isPalindrome).toBe(true);
    const centerClasses = decorationSummaries(pluginState!.decorations)
      .map((deco) => deco.class)
      .filter((cls) => cls.startsWith("pm-center"));
    // the lone center is its own mirror: one decoration carrying both halves
    expect(centerClasses).toEqual(["pm-center1 pm-center2 bg-blue-200"]);
  });

  test("marks the gap that breaks the palindrome", () => {
    const pluginState = palindromePluginKey.getState(createState("abc a"));

    expect(pluginState?.analysis.reading.isPalindrome).toBe(false);
    const gap = decorationSummaries(pluginState!.decorations).find((deco) =>
      deco.class.includes("bg-amber-100"),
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
    expect(summaries.filter((deco) => deco.class.includes("pm-center"))).toEqual([]);
    expect(summaries).toContainEqual({ from: 1, to: 12, class: OPEN_GAP_CLASSES });
  });

  test("marks the gap across paragraphs", () => {
    const pluginState = palindromePluginKey.getState(createState("ab\ncd"));

    const gap = decorationSummaries(pluginState!.decorations).find((deco) =>
      deco.class.includes("bg-amber-100"),
    );
    // "a" and "d" disagree: the gap spans the block separator
    expect(gap).toEqual({ from: 1, to: 7, class: OPEN_GAP_CLASSES });
  });

  test("keeps the gap when a source character decomposes past the end", () => {
    // "각" normalizes to three letters but only the first keeps a position;
    // the gap end must be found by scanning the checker's range inward
    const pluginState = palindromePluginKey.getState(createState("a각"));

    const gap = decorationSummaries(pluginState!.decorations).find((deco) =>
      deco.class.includes("bg-amber-100"),
    );
    expect(gap).toEqual({ from: 1, to: 3, class: OPEN_GAP_CLASSES });
  });

  test("covers a whole astral center character, never half a surrogate pair", () => {
    // "𐐀𐐁𐐀": each astral letter takes two UTF-16 units, so the center 𐐁
    // runs from doc position 3 to 5
    const pluginState = palindromePluginKey.getState(createState("𐐀𐐁𐐀"));

    expect(pluginState?.analysis.reading.isPalindrome).toBe(true);
    const center = decorationSummaries(pluginState!.decorations).find((deco) =>
      deco.class.includes("pm-center"),
    );
    expect(center).toEqual({ from: 3, to: 5, class: "pm-center1 pm-center2 bg-blue-200" });
  });

  test("highlights the full astral letter under the caret and its mirror", () => {
    const base = createState("𐐀a𐐀");
    const state = base.apply(base.tr.setSelection(TextSelection.create(base.doc, 1)));
    const summaries = decorationSummaries(palindromePluginKey.getState(state)!.decorations);

    expect(summaries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ from: 1, to: 3, class: PIVOT_CLASSES }),
        expect.objectContaining({ from: 4, to: 6, class: MIRROR_CLASSES }),
      ]),
    );
  });

  test("gap decorations start and end on whole astral letters", () => {
    const pluginState = palindromePluginKey.getState(createState("𐐀x𐐁"));

    const gap = decorationSummaries(pluginState!.decorations).find((deco) =>
      deco.class.includes("bg-amber-100"),
    );
    // the gap covers the first 𐐀 (1-3), x (3-4), and the second 𐐁 (4-6)
    expect(gap).toEqual({ from: 1, to: 6, class: OPEN_GAP_CLASSES });
  });

  test("highlights the mirrored character of the caret position", () => {
    const base = createState("aba");
    const state = base.apply(base.tr.setSelection(TextSelection.create(base.doc, 1)));
    const summaries = decorationSummaries(palindromePluginKey.getState(state)!.decorations);

    // the caret on the first "a" is mirrored by the last "a"
    expect(summaries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ from: 3, to: 4, class: MIRROR_CLASSES }),
        expect.objectContaining({ from: 1, to: 2, class: PIVOT_CLASSES }),
      ]),
    );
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

    const moved = base.apply(base.tr.setSelection(TextSelection.create(base.doc, 2)));
    const after = palindromePluginKey.getState(moved);

    expect(after?.analysis).toBe(before?.analysis);
    // the caret highlight still follows the new selection
    expect(decorationSummaries(after!.decorations)).toEqual(
      expect.arrayContaining([expect.objectContaining({ from: 2, to: 3, class: MIRROR_CLASSES })]),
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
