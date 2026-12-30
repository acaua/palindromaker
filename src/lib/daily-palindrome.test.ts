import { describe, expect, test } from "vite-plus/test";

import {
  DAILY_STORAGE_KEY,
  dayKey,
  pickDailyPalindrome,
  readDailyPick,
  writeDailyPick,
} from "@/lib/daily-palindrome";
import type { StorageLike } from "@/lib/storage";
import { makeItem } from "@/test/bluesky-post";

const item = (rkey: string, text = "Never odd or even") =>
  makeItem({ uri: `at://did:plc:test/app.bsky.feed.post/${rkey}`, text }, "accountExplore");

const fakeStorage = (): StorageLike & { map: Map<string, string> } => {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
};

describe("dayKey", () => {
  test("uses the reader's local calendar day", () => {
    expect(dayKey(new Date(2026, 8, 8, 23, 59))).toBe("2026-09-08");
    expect(dayKey(new Date(2026, 0, 5, 0, 0))).toBe("2026-01-05");
  });
});

describe("pickDailyPalindrome", () => {
  const day = "2026-09-08";
  const items = [item("b"), item("a"), item("c", "No lemon, no melon")];

  test("does not depend on the order the results arrived in", () => {
    const first = pickDailyPalindrome(items, day, "en");
    expect(first).not.toBeNull();
    expect(pickDailyPalindrome([...items].reverse(), day, "en")?.post.uri).toBe(first?.post.uri);
  });

  test("reuses a remembered pick while it is still a candidate", () => {
    const remembered = items[1].post.uri;
    expect(pickDailyPalindrome(items, day, "en", remembered)?.post.uri).toBe(remembered);
  });

  test("falls back when the remembered pick is gone", () => {
    const first = pickDailyPalindrome(items, day, "en");
    expect(pickDailyPalindrome(items, day, "en", "at://did:plc:gone/post/1")?.post.uri).toBe(
      first?.post.uri,
    );
  });

  test("passes over a lone word, even a remembered one", () => {
    const word = item("0", "Noon");
    expect(pickDailyPalindrome([word], day, "en", word.post.uri)).toBeNull();
    expect(pickDailyPalindrome([word, items[0]], day, "en", word.post.uri)).toBe(items[0]);
  });

  test("needs a palindrome", () => {
    expect(pickDailyPalindrome([item("a", "spoon")], day, "en")).toBeNull();
    expect(pickDailyPalindrome([], day, "en")).toBeNull();
  });
});

describe("daily pick storage", () => {
  const pick = {
    day: "2026-09-08",
    lang: "pt" as const,
    uri: "at://did:plc:test/app.bsky.feed.post/a",
  };

  test("round-trips a pick for the same day and language", () => {
    const storage = fakeStorage();
    writeDailyPick(storage, pick);

    expect(readDailyPick(storage, pick.day, pick.lang)).toEqual(pick);
    expect(readDailyPick(storage, "2026-09-09", pick.lang)).toBeNull();
    expect(readDailyPick(storage, pick.day, "en")).toBeNull();
  });

  test("rejects malformed values", () => {
    const storage = fakeStorage();
    storage.setItem(DAILY_STORAGE_KEY, "not json");
    expect(readDailyPick(storage, pick.day, pick.lang)).toBeNull();

    storage.setItem(
      DAILY_STORAGE_KEY,
      JSON.stringify({ day: pick.day, lang: "xx", uri: pick.uri }),
    );
    expect(readDailyPick(storage, pick.day, pick.lang)).toBeNull();

    storage.setItem(DAILY_STORAGE_KEY, JSON.stringify({ day: pick.day, lang: "pt", uri: "" }));
    expect(readDailyPick(storage, pick.day, pick.lang)).toBeNull();
  });

  test("survives a missing or failing store", () => {
    expect(readDailyPick(null, pick.day, pick.lang)).toBeNull();
    expect(() => writeDailyPick(null, pick)).not.toThrow();

    const failing: StorageLike = {
      getItem: () => null,
      setItem: () => {
        throw new Error("quota");
      },
      removeItem: () => {
        throw new Error("quota");
      },
    };
    expect(() => writeDailyPick(failing, pick)).not.toThrow();
  });
});
