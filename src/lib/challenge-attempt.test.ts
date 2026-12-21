import { describe, expect, test } from "vite-plus/test";

import {
  CHALLENGE_ATTEMPT_KEY,
  clearChallengeAttempt,
  readChallengeAttempt,
  recordChallengeAttempt,
} from "@/lib/challenge-attempt";
import { FailingStorage, MemoryStorage, ThrowingStorage } from "@/test/storages";

describe("challenge attempts", () => {
  test("records, reads and clears an attempt for the day and prompt", () => {
    const storage = new MemoryStorage();
    const day = "2026-12-21";

    expect(readChallengeAttempt(storage, day, "en-starts-s")).toBeNull();
    recordChallengeAttempt(storage, { day, challengeId: "en-starts-s", docId: "doc-a" });
    expect(readChallengeAttempt(storage, day, "en-starts-s")).toBe("doc-a");
    // another day reads as empty
    expect(readChallengeAttempt(storage, "2026-12-22", "en-starts-s")).toBeNull();

    clearChallengeAttempt(storage, day, "en-starts-s");
    expect(readChallengeAttempt(storage, day, "en-starts-s")).toBeNull();
    expect(storage.getItem(CHALLENGE_ATTEMPT_KEY)).toBeNull();
  });

  test("keeps several prompts for the same day and resets on a new day", () => {
    const storage = new MemoryStorage();
    recordChallengeAttempt(storage, { day: "2026-12-21", challengeId: "en-a", docId: "doc-a" });
    recordChallengeAttempt(storage, { day: "2026-12-21", challengeId: "pt-b", docId: "doc-b" });
    expect(readChallengeAttempt(storage, "2026-12-21", "en-a")).toBe("doc-a");
    expect(readChallengeAttempt(storage, "2026-12-21", "pt-b")).toBe("doc-b");

    // a new day starts from a clean map
    recordChallengeAttempt(storage, { day: "2026-12-22", challengeId: "en-a", docId: "doc-c" });
    expect(readChallengeAttempt(storage, "2026-12-22", "en-a")).toBe("doc-c");
    expect(readChallengeAttempt(storage, "2026-12-22", "pt-b")).toBeNull();
  });

  test("ignores corrupt or unknown stored values", () => {
    const storage = new MemoryStorage();
    storage.setItem(CHALLENGE_ATTEMPT_KEY, "{broken");
    expect(readChallengeAttempt(storage, "2026-12-21", "en-a")).toBeNull();
    expect(() =>
      recordChallengeAttempt(storage, { day: "2026-12-21", challengeId: "en-a", docId: "doc-a" }),
    ).not.toThrow();
    expect(readChallengeAttempt(storage, "2026-12-21", "en-a")).toBe("doc-a");

    storage.setItem(CHALLENGE_ATTEMPT_KEY, JSON.stringify({ version: 2, day: "2026-12-21" }));
    expect(readChallengeAttempt(storage, "2026-12-21", "en-a")).toBeNull();
  });

  test("degrades quietly when storage is blocked", () => {
    for (const storage of [null, new ThrowingStorage(), new FailingStorage()]) {
      expect(readChallengeAttempt(storage, "2026-12-21", "en-a")).toBeNull();
      expect(() =>
        recordChallengeAttempt(storage, { day: "2026-12-21", challengeId: "en-a", docId: "doc-a" }),
      ).not.toThrow();
      expect(() => clearChallengeAttempt(storage, "2026-12-21", "en-a")).not.toThrow();
    }
  });
});
