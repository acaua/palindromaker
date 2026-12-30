import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { isHistoryTransaction } from "@tiptap/pm/history";
import type { Transaction } from "@tiptap/pm/state";

import { evaluateChallenge } from "@/lib/challenge";
import type { Challenge } from "@/lib/challenge";
import { analyzeDoc } from "@/lib/doc-analysis";

// "aa" and a lone letter read the same both ways without anyone meaning it
const MIN_LETTERS = 3;

// Whether this edit is the one that finished the work, which the editor marks
// once. With mirror editing on every keystroke leaves a palindrome, so only a
// completed challenge counts there. Bringing a text back (undo, redo, a restored
// version, the example) finishes nothing.
export const isFinishingEdit = ({
  transaction,
  after,
  mirror,
  challenge,
}: {
  transaction: Transaction;
  // the document once appended edits (the mirrored letters) are in
  after: ProseMirrorNode;
  mirror: boolean;
  challenge: Challenge | null;
}): boolean => {
  if (!transaction.docChanged || isHistoryTransaction(transaction)) return false;
  // setContent marks its transactions with this, whatever its value
  if (transaction.getMeta("preventUpdate") !== undefined) return false;

  const was = analyzeDoc(transaction.before);
  const now = analyzeDoc(after);
  if (
    challenge &&
    evaluateChallenge(challenge, now.raw) === "met" &&
    evaluateChallenge(challenge, was.raw) !== "met"
  ) {
    return true;
  }
  return (
    !mirror &&
    now.reading.isPalindrome &&
    !was.reading.isPalindrome &&
    now.reading.letters.length >= MIN_LETTERS
  );
};
