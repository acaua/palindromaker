import { describe, expect, test } from "vite-plus/test";

import {
  CHALLENGE_STORAGE_KEY,
  readChallengeProgress,
  recordChallengeCompletion,
} from "@/lib/challenge-progress";
import { dayKey } from "@/lib/local-day";
import { FailingStorage, MemoryStorage } from "@/test/storages";

const day = (year: number, month: number, date: number): string =>
  dayKey(new Date(year, month - 1, date, 12));

const complete = (
  storage: Parameters<typeof recordChallengeCompletion>[0],
  dayKeyValue: string,
  today: string,
  challengeId = "en-a",
) => recordChallengeCompletion(storage, { day: dayKeyValue, today, challengeId });

describe("challenge progress", () => {
  test("starts empty and does not invent a streak", () => {
    const storage = new MemoryStorage();
    expect(readChallengeProgress(storage, "2026-12-08")).toMatchObject({
      current: 0,
      longest: 0,
      completedToday: false,
      completedChallengeId: null,
    });
  });

  test("records today once, with the prompt that earned it", () => {
    const storage = new MemoryStorage();
    const today = day(2026, 12, 8);

    const first = complete(storage, today, today, "en-a");
    expect(first.counted).toBe(true);
    expect(first.progress).toMatchObject({
      current: 1,
      longest: 1,
      completedToday: true,
      completedChallengeId: "en-a",
    });

    const again = complete(storage, today, today, "en-a");
    expect(again.counted).toBe(false);
    expect(again.progress.current).toBe(1);

    expect(readChallengeProgress(storage, today).current).toBe(1);
    expect(readChallengeProgress(storage, today).completedChallengeId).toBe("en-a");
  });

  test("another prompt on the same day is practice and keeps the first id", () => {
    const storage = new MemoryStorage();
    const today = day(2026, 12, 8);

    complete(storage, today, today, "en-a");
    const second = complete(storage, today, today, "pt-b");

    expect(second.counted).toBe(false);
    expect(second.progress.completedChallengeId).toBe("en-a");
    expect(readChallengeProgress(storage, today).completedChallengeId).toBe("en-a");
  });

  test("the completed id belongs to today only", () => {
    const storage = new MemoryStorage();
    const first = day(2026, 12, 7);
    const second = day(2026, 12, 8);

    complete(storage, first, first, "en-a");
    complete(storage, second, second, "en-b");

    expect(readChallengeProgress(storage, second).completedChallengeId).toBe("en-b");
    expect(readChallengeProgress(storage, day(2026, 12, 9)).completedChallengeId).toBeNull();
  });

  test("a legacy day without a prompt id stays conservative", () => {
    const storage = new MemoryStorage();
    const today = day(2026, 12, 8);
    storage.setItem(
      CHALLENGE_STORAGE_KEY,
      JSON.stringify({ version: 1, days: [today], longest: 1 }),
    );

    expect(readChallengeProgress(storage, today)).toMatchObject({
      completedToday: true,
      completedChallengeId: null,
    });
  });

  test("consecutive days build a streak", () => {
    const storage = new MemoryStorage();
    const first = day(2026, 12, 7);
    const second = day(2026, 12, 8);

    complete(storage, first, first);
    const result = complete(storage, second, second);

    expect(result.progress).toMatchObject({ current: 2, longest: 2, completedToday: true });
  });

  test("a missed day resets the current streak but keeps the longest", () => {
    const storage = new MemoryStorage();
    const first = day(2026, 12, 4);
    const second = day(2026, 12, 5);
    const later = day(2026, 12, 8);

    complete(storage, first, first);
    complete(storage, second, second);
    const result = complete(storage, later, later);

    expect(result.progress).toMatchObject({ current: 1, longest: 2 });
    // the next day is still within the living streak; the one after is not
    expect(readChallengeProgress(storage, day(2026, 12, 9)).current).toBe(1);
    expect(readChallengeProgress(storage, day(2026, 12, 10)).current).toBe(0);
  });

  test("practice (another day's prompt) never moves the streak", () => {
    const storage = new MemoryStorage();
    const today = day(2026, 12, 8);
    const yesterday = day(2026, 12, 7);

    const result = complete(storage, yesterday, today);
    expect(result.counted).toBe(false);
    expect(result.progress.completedToday).toBe(false);
    expect(readChallengeProgress(storage, today).current).toBe(0);
  });

  test("ignores a malformed history instead of crashing", () => {
    const storage = new MemoryStorage();
    for (const raw of [
      "not json",
      JSON.stringify({ version: 2, days: ["2026-12-08"], longest: 3 }),
      JSON.stringify({ version: 1, days: ["not-a-day", 42], longest: -1 }),
      JSON.stringify({ version: 1, days: ["2026-02-31"], longest: 2 }),
      JSON.stringify({
        version: 1,
        days: ["2026-12-08"],
        longest: 1,
        completed: { day: "2026-12-08", id: "" },
      }),
    ]) {
      storage.setItem(CHALLENGE_STORAGE_KEY, raw);
      expect(() => readChallengeProgress(storage, "2026-12-08")).not.toThrow();
    }
    storage.setItem(CHALLENGE_STORAGE_KEY, "not json");
    expect(readChallengeProgress(storage, "2026-12-08").current).toBe(0);
  });

  test("a blocked store still completes in the session but cannot persist", () => {
    const storage = new FailingStorage();
    const today = day(2026, 12, 8);
    const result = complete(storage, today, today);

    expect(result.counted).toBe(false);
    expect(result.progress).toMatchObject({
      current: 1,
      completedToday: true,
      completedChallengeId: "en-a",
    });
    expect(readChallengeProgress(storage, today).completedToday).toBe(false);
  });

  test("prunes old days but keeps the longest run", () => {
    const storage = new MemoryStorage();
    const days: string[] = [];
    let cursor = new Date(2020, 0, 1, 12);
    for (let index = 0; index < 4200; index += 1) {
      days.push(dayKey(cursor));
      cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 1, 12);
    }
    storage.setItem(
      CHALLENGE_STORAGE_KEY,
      JSON.stringify({ version: 1, days, longest: days.length }),
    );

    const today = dayKey(cursor);
    const result = complete(storage, today, today);
    expect(result.counted).toBe(true);
    expect(result.progress.longest).toBeGreaterThanOrEqual(4201);
    expect(result.progress.current).toBe(4000);
    expect(result.progress.days).toHaveLength(4000);
    expect(result.progress.completedChallengeId).toBe("en-a");
  });
});
