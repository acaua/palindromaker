import { describe, expect, test } from "vite-plus/test";
import { EditorState, TextSelection } from "@tiptap/pm/state";

import { buildDoc } from "@/test/schema";
import { analyzeDoc } from "./doc-analysis";
import { wordInsertMode, wordInsertTransaction } from "./word-insert";
import type { WordInsertMode } from "./word-insert";

// the document with the caret at doc position `caret`, then the word
// inserted: the text with "|" marking where the caret ended up, so both
// halves and the caret between them are checked in one assertion
const insert = (
  text: string,
  caret: number,
  word: string,
  mode: WordInsertMode = "mirrored",
): { text: string; isPalindrome: boolean } => {
  const doc = buildDoc(text);
  const state = EditorState.create({
    doc,
    selection: TextSelection.create(doc, caret),
  });

  const next = state.apply(wordInsertTransaction(state, word, mode));
  const inserted = next.doc.textBetween(0, next.doc.content.size, "\n", "\n");
  // textBetween drops the block tokens the caret position counts
  const caretIndex = next.selection.from - 1;

  return {
    text: `${inserted.slice(0, caretIndex)}|${inserted.slice(caretIndex)}`,
    isPalindrome: analyzeDoc(next.doc).reading.isPalindrome,
  };
};

describe("inserting a word with mirroring", () => {
  test("the word goes in at the caret and its mirror opposite", () => {
    expect(insert("ovo", 1, "amor").text).toBe("amor| ovo roma");
    expect(insert("ovo", 4, "amor").text).toBe("roma ovo amor|");
    expect(insert("abba", 3, "amor").text).toBe("ab amor| roma ba");
  });

  test("the caret lands between the word and its mirror", () => {
    // where typing the word would have left it: the next word goes on
    // building the palindrome inwards
    const { text } = insert("amor ovo roma", 6, "casa");

    expect(text).toBe("amor casa| ovo asac roma");
  });

  test("an empty document takes the word and its mirror side by side", () => {
    expect(insert("", 1, "amor").text).toBe("amor| roma");
  });

  test("a word that reads the same both ways is its own mirror at the center", () => {
    // the caret is the center in letter space, so one copy keeps the text
    // a palindrome; anywhere else the word still needs its mirror
    expect(insert("", 1, "ovo").text).toBe("ovo|");
    expect(insert("abba", 3, "ovo").text).toBe("ab ovo| ba");
    expect(insert("amor ovo roma", 6, "arara").text).toBe("amor arara| ovo arara roma");
  });

  test("a one-letter word at the center goes in once", () => {
    // a single letter is also a single-character insert, which the mirror
    // plugin would duplicate if the transaction were not marked as its own
    expect(insert("a,,a", 3, "a").text).toBe("a,a|,a");
  });

  test("the text still reads the same both ways", () => {
    const cases: Array<[string, number, string]> = [
      ["", 1, "amor"],
      ["", 1, "ovo"],
      ["", 1, "a"],
      ["ovo", 1, "amor"],
      ["ovo", 2, "amor"],
      ["ovo", 3, "amor"],
      ["ovo", 4, "amor"],
      ["abba", 1, "amor"],
      ["abba", 3, "amor"],
      ["abba", 3, "ovo"],
      ["a, a", 3, "amor"],
      ["ab\nba", 3, "amor"],
      ["socorram-me subi no onibus em marrocos", 12, "amor"],
      ["", 1, "한"],
      ["ovo", 1, "한"],
      ["", 1, "𐐀"],
    ];

    for (const [text, caret, word] of cases) {
      const result = insert(text, caret, word);
      expect(result.isPalindrome, `${text} @${caret} + ${word}`).toBe(true);
    }
  });

  test("works across paragraphs", () => {
    expect(insert("ab\nba", 3, "amor").text).toBe("ab amor| roma\nba");
  });

  test("a word after a composed expansion mirrors around it", () => {
    // "가" reads as two letters sharing one position: the caret past it
    // has passed both, so the word mirrors between the center and the ᅡ
    const afterHangul = insert("가bᅡᄀ", 3, "cd");

    expect(afterHangul.text).toBe("가 dc b cd| ᅡᄀ");
    expect(afterHangul.isPalindrome).toBe(true);
  });

  test("a word whose mirror point falls inside an expansion goes in alone", () => {
    // the caret after the precomposed ᅡ mirrors into the middle of the
    // leading "가": no whole-character insert lands there, so the word
    // goes in unmirrored and what remains is not a palindrome
    const unmirrored = insert("가bᅡᄀ", 4, "cd");

    expect(unmirrored.text).toBe("가bᅡ cd| ᄀ");
    expect(unmirrored.isPalindrome).toBe(false);
  });

  test("a word that expands into several letters takes its letter-space mirror", () => {
    // 한 reverses as jamo, not as a syllable: the mirror side is ᆫᅡᄒ
    const result = insert("", 1, "한");

    expect(result.text).toBe("한| ᆫᅡᄒ");
    expect(result.isPalindrome).toBe(true);
  });
});

describe("spacing", () => {
  test("a space keeps the word from fusing with a neighbouring letter", () => {
    expect(insert("ovo", 2, "casa", "caret").text).toBe("o casa| vo");
  });

  test("no space is added where the neighbour is not a letter", () => {
    expect(insert("a, a", 3, "casa", "caret").text).toBe("a,casa| a");
  });

  test("a space keeps the word from fusing with an astral neighbouring letter", () => {
    // "𐐀" takes two UTF-16 units; the neighbour check must still see it
    const doc = buildDoc("𐐀");
    const state = EditorState.create({ doc, selection: TextSelection.create(doc, 3) });
    const next = state.apply(wordInsertTransaction(state, "casa", "caret"));

    expect(next.doc.textBetween(0, next.doc.content.size, "\n", "\n")).toBe("𐐀 casa");
  });

  test("the ends of a block need no space", () => {
    expect(insert("", 1, "casa", "caret").text).toBe("casa|");
    expect(insert("ab\nba", 3, "casa", "caret").text).toBe("ab casa|\nba");
  });
});

describe("word insert mode", () => {
  const state = (text: string) => EditorState.create({ doc: buildDoc(text) });

  test("reports what a word finder click will do", () => {
    expect(wordInsertMode(state("aba"), false)).toBe("caret");
    expect(wordInsertMode(state("aba"), true)).toBe("mirrored");
    expect(wordInsertMode(state("abc"), true)).toBe("paused");
  });
});

describe("inserting a word without mirroring", () => {
  test("the word goes in at the caret alone", () => {
    expect(insert("ovo", 1, "amor", "caret").text).toBe("amor| ovo");
    expect(insert("ovo", 4, "amor", "caret").text).toBe("ovo amor|");
  });

  test("a paused mirror inserts at the caret too", () => {
    // mirroring a text that already reads differently both ways cannot
    // repair it, so the word goes in where it was asked for
    expect(insert("hello", 6, "amor", "paused").text).toBe("hello amor|");
  });

  test("nothing is deleted when text is selected", () => {
    const doc = buildDoc("ovo");
    const state = EditorState.create({
      doc,
      selection: TextSelection.create(doc, 1, 4),
    });

    const next = state.apply(wordInsertTransaction(state, "amor", "caret"));

    expect(next.doc.textBetween(0, next.doc.content.size)).toBe("amor ovo");
  });
});
