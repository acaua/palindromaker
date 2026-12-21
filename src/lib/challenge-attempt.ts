import { readJson } from "@/lib/storage";
import type { StorageLike } from "@/lib/storage";

// One day's started challenge documents. It is a convenience pointer (not
// document content): losing it only means the daily page offers Start again.
// Attempts are keyed by challenge id so switching languages or practice
// prompts on the same day does not lose another prompt's draft.
export const CHALLENGE_ATTEMPT_KEY = "palindromaker:challenge-attempt:v1";

interface StoredAttempts {
  version: 1;
  day: string;
  attempts: Record<string, string>;
}

const decode = (storage: StorageLike | null): StoredAttempts | null => {
  const parsed = readJson(storage, CHALLENGE_ATTEMPT_KEY);
  if (typeof parsed !== "object" || parsed === null) return null;
  const { version, day, attempts } = parsed as {
    version?: unknown;
    day?: unknown;
    attempts?: unknown;
  };
  if (version !== 1 || typeof day !== "string" || day === "") return null;
  if (typeof attempts !== "object" || attempts === null) return null;
  const clean: Record<string, string> = {};
  for (const [challengeId, docId] of Object.entries(attempts)) {
    if (challengeId !== "" && typeof docId === "string" && docId !== "") {
      clean[challengeId] = docId;
    }
  }
  return { version: 1, day, attempts: clean };
};

const write = (storage: StorageLike | null, value: StoredAttempts | null): void => {
  if (!storage) return;
  try {
    if (value === null) storage.removeItem(CHALLENGE_ATTEMPT_KEY);
    else storage.setItem(CHALLENGE_ATTEMPT_KEY, JSON.stringify(value));
  } catch {
    // storage full or blocked: best effort, use Start again next time
  }
};

export const readChallengeAttempt = (
  storage: StorageLike | null,
  day: string,
  challengeId: string,
): string | null => {
  const stored = decode(storage);
  if (!stored || stored.day !== day) return null;
  return stored.attempts[challengeId] ?? null;
};

export const recordChallengeAttempt = (
  storage: StorageLike | null,
  { day, challengeId, docId }: { day: string; challengeId: string; docId: string },
): void => {
  if (day === "" || challengeId === "" || docId === "") return;
  const stored = decode(storage);
  const attempts = stored?.day === day ? { ...stored.attempts } : {};
  attempts[challengeId] = docId;
  write(storage, { version: 1, day, attempts });
};

export const clearChallengeAttempt = (
  storage: StorageLike | null,
  day: string,
  challengeId: string,
): void => {
  const stored = decode(storage);
  if (!stored || stored.day !== day) return;
  delete stored.attempts[challengeId];
  write(storage, Object.keys(stored.attempts).length === 0 ? null : stored);
};
