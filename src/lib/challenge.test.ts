import { describe, expect, test } from "vite-plus/test";

import {
  challengeById,
  challengeForDay,
  evaluateChallenge,
  isTodayChallenge,
  lettersOf,
} from "@/lib/challenge";
import type { Challenge } from "@/lib/challenge";
import { CHALLENGES } from "@/lib/challenges";
import { LANGUAGES } from "@/lib/dictionary";

const challenge = (entry: Challenge): Challenge => entry;

const MAN = challenge({
  id: "test-complete",
  kind: "complete",
  title: "",
  seed: "A man, a plan, a ca",
});

const CONTAINS_MOON = challenge({
  id: "test-contains",
  kind: "contains",
  title: "",
  word: "moon",
});

describe("lettersOf", () => {
  test("drops punctuation, digits, case and accents", () => {
    expect(lettersOf("A man, a plan, a canal: panama!")).toBe("amanaplanacanalpanama");
    expect(lettersOf("Élu par cette crapule")).toBe("eluparcettecrapule");
    expect(lettersOf("123 — !")).toBe("");
  });
});

describe("evaluateChallenge", () => {
  test("an empty or letterless text has not started", () => {
    expect(evaluateChallenge(CONTAINS_MOON, "")).toBe("noLetters");
    expect(evaluateChallenge(CONTAINS_MOON, "123 !?")).toBe("noLetters");
  });

  test("every kind first requires a palindrome", () => {
    expect(evaluateChallenge(CONTAINS_MOON, "moon noo")).toBe("notPalindrome");
    expect(evaluateChallenge(MAN, "A man, a plan")).toBe("notPalindrome");
  });

  test("contains compares normalized letters", () => {
    expect(evaluateChallenge(CONTAINS_MOON, "moon noom")).toBe("met");
    expect(evaluateChallenge(CONTAINS_MOON, "star rats")).toBe("missingWord");
    expect(
      evaluateChallenge(
        challenge({ id: "t", kind: "contains", title: "", word: "café" }),
        "cafe efac",
      ),
    ).toBe("met");
  });

  test("starts and ends match the first and last letters", () => {
    const starts = challenge({ id: "t", kind: "starts", title: "", word: "s" });
    const ends = challenge({ id: "t", kind: "ends", title: "", word: "s" });
    const text = "Sator arepo tenet opera rotas";
    expect(evaluateChallenge(starts, text)).toBe("met");
    expect(evaluateChallenge(ends, text)).toBe("met");
    expect(evaluateChallenge(starts, "Anita lava la tina")).toBe("wrongStart");
    expect(evaluateChallenge(ends, "Anita lava la tina")).toBe("wrongEnd");
  });

  test("center compares one lone letter or the center pair exactly", () => {
    const lone = challenge({ id: "t", kind: "center", title: "", center: "a" });
    const pair = challenge({ id: "t", kind: "center", title: "", center: "bb" });
    expect(evaluateChallenge(lone, "aaa")).toBe("met");
    expect(evaluateChallenge(lone, "aba")).toBe("wrongCenter");
    expect(evaluateChallenge(lone, "abba")).toBe("wrongCenter");
    expect(evaluateChallenge(pair, "abba")).toBe("met");
    expect(evaluateChallenge(pair, "aba")).toBe("wrongCenter");
  });

  test("center slicing counts code points when an astral letter comes first", () => {
    // the center "a" is code point 1; slicing the letters string by UTF-16
    // index would land on the low surrogate of the leading 𐐀 instead
    const lone = challenge({ id: "t", kind: "center", title: "", center: "a" });
    expect(evaluateChallenge(lone, "𐐀a𐐀")).toBe("met");
  });

  test("length counts letters, not raw characters", () => {
    const short = challenge({ id: "t", kind: "length", title: "", min: 4, max: 8 });
    const long = challenge({ id: "t", kind: "length", title: "", min: 1, max: 2 });
    expect(evaluateChallenge(short, "aba")).toBe("tooShort");
    expect(evaluateChallenge(short, "A man, a plan, a canal: panama")).toBe("tooLong");
    expect(evaluateChallenge(long, "aba")).toBe("tooLong");
    expect(evaluateChallenge(long, "aa")).toBe("met");
  });

  test("complete needs the seed as a prefix and a palindrome", () => {
    expect(evaluateChallenge(MAN, "A man, a plan, a canal: panama")).toBe("met");
    // the seed alone is not a palindrome
    expect(evaluateChallenge(MAN, "A man, a plan, a ca")).toBe("notPalindrome");
    // a palindrome that does not keep the seed
    expect(evaluateChallenge(MAN, "Anita lava la tina")).toBe("wrongStart");
  });
});

describe("the curated pools", () => {
  test("every language has a non-empty pool with unique ids", () => {
    const ids = new Set<string>();
    for (const { code } of LANGUAGES) {
      const pool = CHALLENGES[code];
      expect(pool.length).toBeGreaterThan(0);
      for (const entry of pool) {
        expect(entry.id.startsWith(`${code === "pt-br" ? "pt" : code}-`)).toBe(true);
        expect(entry.title.trim()).not.toBe("");
        expect(ids.has(entry.id)).toBe(false);
        ids.add(entry.id);
      }
    }
  });

  test("each kind carries the fields it needs", () => {
    for (const { code } of LANGUAGES) {
      for (const entry of CHALLENGES[code]) {
        switch (entry.kind) {
          case "contains":
          case "starts":
          case "ends":
            expect(lettersOf(entry.word)).not.toBe("");
            break;
          case "center":
            expect(lettersOf(entry.center).length).toBeGreaterThanOrEqual(1);
            expect(lettersOf(entry.center).length).toBeLessThanOrEqual(2);
            break;
          case "length":
            expect(entry.min).toBeGreaterThan(0);
            expect(entry.min).toBeLessThanOrEqual(entry.max);
            break;
          case "complete":
            expect(lettersOf(entry.seed)).not.toBe("");
            // a seed that already satisfies the prompt would be trivial
            expect(evaluateChallenge(entry, entry.seed)).not.toBe("met");
            break;
        }
      }
    }
  });

  test("every complete seed has a known palindrome that finishes it", () => {
    const completions: Record<string, string> = {
      "en-complete-man": "A man, a plan, a canal: panama",
      "pt-complete-grama": "A grama é amarga",
      "es-complete-anita": "Anita lava la tina",
      "de-complete-lager": "Lagerregal",
      "fr-complete-elu": "Élu par cette crapule",
      "it-complete-topi": "I topi non avevano nipoti",
    };
    for (const [id, full] of Object.entries(completions)) {
      const found = challengeById(id);
      expect(found).not.toBeNull();
      expect(evaluateChallenge(found!.challenge, full)).toBe("met");
    }
  });
});

describe("challengeForDay", () => {
  test("is deterministic for a day and language", () => {
    const date = new Date(2026, 11, 8, 12);
    expect(challengeForDay("en", date).id).toBe(challengeForDay("en", date).id);
  });

  test("moves across days and languages", () => {
    const first = challengeForDay("en", new Date(2026, 11, 8, 12));
    const second = challengeForDay("en", new Date(2026, 11, 9, 12));
    const other = challengeForDay("pt-br", new Date(2026, 11, 8, 12));
    expect([first.id, second.id, other.id]).not.toHaveLength(1);
  });

  test("shows the whole pool before any prompt returns", () => {
    for (const { code } of LANGUAGES) {
      const size = CHALLENGES[code].length;
      // across a year end and both daylight-saving changes
      const ids = Array.from(
        { length: 400 },
        (_, offset) => challengeForDay(code, new Date(2026, 8, 1 + offset, 12)).id,
      );
      for (let start = 0; start + size <= ids.length; start += 1) {
        expect(new Set(ids.slice(start, start + size)).size).toBe(size);
      }
    }
  });

  test("keeps the same prompt from the first to the last minute of a day", () => {
    const early = challengeForDay("en", new Date(2026, 11, 8, 0, 0, 1));
    const late = challengeForDay("en", new Date(2026, 11, 8, 23, 59, 59));
    expect(early.id).toBe(late.id);
  });

  test("still picks a prompt when the clock is set before 1970", () => {
    expect(CHALLENGES.en).toContain(challengeForDay("en", new Date(1969, 5, 3, 12)));
  });

  test("always returns a pool member", () => {
    for (const { code } of LANGUAGES) {
      const pool = CHALLENGES[code];
      for (let offset = 0; offset < 60; offset += 1) {
        const date = new Date(2026, 0, 1 + offset, 12);
        expect(pool).toContain(challengeForDay(code, date));
      }
    }
  });
});

describe("challengeById and isTodayChallenge", () => {
  test("finds a challenge across pools, and null when unknown", () => {
    expect(challengeById("en-complete-man")?.language).toBe("en");
    expect(challengeById("pt-complete-grama")?.challenge.id).toBe("pt-complete-grama");
    expect(challengeById("nope")).toBeNull();
    expect(challengeById(undefined)).toBeNull();
  });

  test("only the day's own prompt counts as today's", () => {
    const date = new Date(2026, 11, 8, 12);
    const today = challengeForDay("en", date);
    const other = CHALLENGES.en.find((entry) => entry.id !== today.id);
    expect(other).toBeDefined();
    expect(isTodayChallenge({ challenge: today, language: "en" }, date)).toBe(true);
    expect(isTodayChallenge({ challenge: other!, language: "en" }, date)).toBe(false);
  });
});
