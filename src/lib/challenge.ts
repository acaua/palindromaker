import { isLetter, normalizeText } from "@/lib/check-palindrome";
import { CHALLENGES } from "@/lib/challenges";
import type { Language } from "@/lib/dictionary";
import { buildLetterSpace } from "@/lib/letter-space";
import { dayNumber } from "@/lib/local-day";

export type ChallengeKind = "contains" | "starts" | "ends" | "center" | "length" | "complete";

interface ChallengeBase {
  // stable across visits and shareable in the URL, e.g. "en-contains-moon"
  id: string;
  // the prompt, written in the challenge's own language
  title: string;
}

// A daily prompt. Every challenge requires a palindrome; the kind narrows
// what else it has to satisfy. A discriminated union keeps the pool from
// carrying a word where a seed belongs (and makes the evaluator exhaustive).
export type Challenge = ChallengeBase &
  (
    | { kind: "contains"; word: string }
    | { kind: "starts" | "ends"; word: string }
    | { kind: "center"; center: string }
    | { kind: "length"; min: number; max: number }
    | { kind: "complete"; seed: string }
  );

// The evaluator's answer, as a primitive: the editor's selector can return
// this directly, so a keystroke that leaves the status unchanged does not
// re-render the banner.
export type ChallengeStatus =
  | "met"
  | "noLetters"
  | "notPalindrome"
  | "missingWord"
  | "wrongStart"
  | "wrongEnd"
  | "wrongCenter"
  | "tooShort"
  | "tooLong";

// the checker's view of a text, in letter space: accents and case gone,
// punctuation and digits dropped. The same normalization every other
// surface uses.
export const lettersOf = (text: string): string => {
  const normalized = normalizeText(text);
  let letters = "";
  for (const char of normalized) {
    if (isLetter(char)) letters += char;
  }
  return letters;
};

// Every challenge first has to read the same both ways; only then does its
// kind matter. Center is compared exactly: a one-letter target means a lone
// center, a two-letter target means the center pair.
export const evaluateChallenge = (challenge: Challenge, raw: string): ChallengeStatus => {
  const letters = lettersOf(raw);
  if (letters === "") return "noLetters";

  const reading = buildLetterSpace(normalizeText(raw), () => undefined);
  if (!reading.isPalindrome) return "notPalindrome";

  switch (challenge.kind) {
    case "contains":
      return letters.includes(lettersOf(challenge.word)) ? "met" : "missingWord";
    case "starts":
      return letters.startsWith(lettersOf(challenge.word)) ? "met" : "wrongStart";
    case "ends":
      return letters.endsWith(lettersOf(challenge.word)) ? "met" : "wrongEnd";
    case "center": {
      if (!reading.center) return "wrongCenter";
      const [start, end] = reading.center;
      // letters is indexed by code point, not UTF-16 unit: slice by code
      // points so an astral letter before the center cannot shift it
      return Array.from(letters)
        .slice(start, end + 1)
        .join("") === lettersOf(challenge.center)
        ? "met"
        : "wrongCenter";
    }
    case "length":
      if (letters.length < challenge.min) return "tooShort";
      if (letters.length > challenge.max) return "tooLong";
      return "met";
    case "complete":
      return letters.startsWith(lettersOf(challenge.seed)) ? "met" : "wrongStart";
    default: {
      // exhaustive: a new kind is a compile error, not a runtime surprise
      const never: never = challenge;
      return never;
    }
  }
};

// FNV-1a: a stable scramble, so the rotation below needs no stored state.
const hash = (value: string): number => {
  let result = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    result ^= value.charCodeAt(index);
    result = Math.imul(result, 0x01000193) >>> 0;
  }
  return result >>> 0;
};

// Each pool in a fixed scrambled order. The days walk through it one prompt at
// a time, so a prompt only returns after every other one has had its day;
// hashing the date instead repeated prompts on consecutive days. The scramble
// keeps the prompts of one kind, which sit together in the pool, apart.
const rotationOf = (pool: readonly Challenge[]): readonly Challenge[] =>
  [...pool].sort((a, b) => hash(a.id) - hash(b.id));

const ROTATIONS: Record<Language, readonly Challenge[]> = {
  "pt-br": rotationOf(CHALLENGES["pt-br"]),
  en: rotationOf(CHALLENGES.en),
  es: rotationOf(CHALLENGES.es),
  de: rotationOf(CHALLENGES.de),
  fr: rotationOf(CHALLENGES.fr),
  it: rotationOf(CHALLENGES.it),
};

export const challengeForDay = (language: Language, date: Date = new Date()): Challenge => {
  const rotation = ROTATIONS[language];
  // the double modulo keeps a clock set before 1970 inside the pool
  const index = ((dayNumber(date) % rotation.length) + rotation.length) % rotation.length;
  return rotation[index];
};

export interface LocatedChallenge {
  challenge: Challenge;
  language: Language;
}

// What the editor needs to show and record a prompt: the challenge itself,
// whether it is today's (only then does it extend the streak), and the local
// day the document was opened.
export interface AttachedChallenge {
  challenge: Challenge;
  counts: boolean;
  today: string;
}

// A challenge link carries the id, not the day: the page can open a past
// prompt as practice. Duplicate ids are rejected by the pool tests.
export const challengeById = (id: string | undefined): LocatedChallenge | null => {
  if (!id) return null;
  for (const [language, pool] of Object.entries(CHALLENGES)) {
    const challenge = pool.find((entry) => entry.id === id);
    if (challenge) return { challenge, language: language as Language };
  }
  return null;
};

// Only the prompt the day actually selected extends the streak; a shared
// practice link runs the same checks without touching it.
export const isTodayChallenge = (located: LocatedChallenge, date: Date = new Date()): boolean =>
  challengeForDay(located.language, date).id === located.challenge.id;
