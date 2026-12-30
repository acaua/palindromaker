import { history, redo, undo } from "@tiptap/pm/history";
import { EditorState } from "@tiptap/pm/state";
import type { Transaction } from "@tiptap/pm/state";
import { describe, expect, test } from "vite-plus/test";

import type { Challenge } from "@/lib/challenge";
import { schema } from "@/lib/editor-schema";
import { isFinishingEdit } from "@/lib/finishing-moment";
import { textToDoc } from "@/lib/share-link";

const stateOf = (text: string) =>
  EditorState.create({ doc: schema.nodeFromJSON(textToDoc(text)), plugins: [history()] });

const finishes = (
  transaction: Transaction,
  { mirror = false, challenge = null as Challenge | null } = {},
) => isFinishingEdit({ transaction, after: transaction.doc, mirror, challenge });

const typeAtEnd = (state: EditorState, text: string) =>
  state.tr.insertText(text, state.doc.content.size - 1);

const startsWithA: Challenge = { id: "a", kind: "starts", title: "", word: "a" };

describe("isFinishingEdit", () => {
  test("the letter that completes a palindrome finishes it", () => {
    expect(finishes(typeAtEnd(stateOf("abb"), "a"))).toBe(true);
    expect(finishes(typeAtEnd(stateOf("abb"), "x"))).toBe(false);
  });

  test("a palindrome that grows, or two letters alike, finish nothing", () => {
    expect(finishes(typeAtEnd(stateOf("aba"), "."))).toBe(false);
    expect(finishes(typeAtEnd(stateOf("a"), "a"))).toBe(false);
  });

  test("with mirroring on only a completed challenge counts", () => {
    const edit = typeAtEnd(stateOf("abb"), "a");
    expect(finishes(edit, { mirror: true })).toBe(false);
    expect(finishes(edit, { mirror: true, challenge: startsWithA })).toBe(true);
  });

  test("a challenge already met is not completed again", () => {
    const edit = typeAtEnd(stateOf("aba"), "!");
    expect(finishes(edit, { mirror: true, challenge: startsWithA })).toBe(false);
  });

  test("undo and redo finish nothing", () => {
    let state = stateOf("abba");
    state = state.apply(typeAtEnd(state, "x"));
    let seen: boolean | null = null;
    undo(state, (transaction) => {
      seen = finishes(transaction);
      state = state.apply(transaction);
    });
    expect(state.doc.textContent).toBe("abba");
    expect(seen).toBe(false);
    redo(state, (transaction) => {
      seen = finishes(transaction);
    });
    expect(seen).toBe(false);
  });

  test("a restored text finishes nothing", () => {
    const edit = typeAtEnd(stateOf("abb"), "a").setMeta("preventUpdate", false);
    expect(finishes(edit)).toBe(false);
  });

  test("moving the caret finishes nothing", () => {
    expect(finishes(stateOf("abba").tr)).toBe(false);
  });
});
