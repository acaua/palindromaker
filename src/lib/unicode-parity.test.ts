import { describe, expect, test } from "vite-plus/test";

import { buildDoc } from "@/test/schema";
import checkPalindrome from "@/lib/check-palindrome";
import { evaluateChallenge } from "@/lib/challenge";
import { analyzeDoc } from "@/lib/doc-analysis";
import { readsBothWays } from "@/lib/letters";
import { analyzeReaderText } from "@/lib/reader-analysis";

// The checker, the editor analysis, the reader analysis and the challenge
// evaluator must all give the same answer for the same text. These are the
// edge cases where their normalization used to disagree.
const TEXTS = [
  "A man, a plan, a canal: Panama!",
  "ΑΣ ΣΑ",
  "ας σα",
  "ΟΣ ΣΟ",
  "ος σο",
  "𐐀a𐐀",
  "𐐀𐐀",
  "가bᅡᄀ",
  "가나",
  "e\u0301a\u0301",
  "hello world",
  "ab",
];

const challenge = {
  id: "parity",
  title: "Parity",
  kind: "length" as const,
  min: 1,
  max: 1_000,
};

describe("Unicode parity across surfaces", () => {
  for (const text of TEXTS) {
    test(JSON.stringify(text), () => {
      const expected = checkPalindrome(text).isPalindrome;

      expect(readsBothWays(text)).toBe(expected);
      expect(analyzeReaderText(text).isPalindrome).toBe(expected);
      expect(analyzeDoc(buildDoc(text)).reading.isPalindrome).toBe(expected);

      const status = evaluateChallenge(challenge, text);
      expect(status).toBe(expected ? "met" : "notPalindrome");
    });
  }
});
