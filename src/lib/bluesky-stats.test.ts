import { describe, expect, test } from "vite-plus/test";

import { palindromeStats } from "@/lib/bluesky-stats";
import { makeItem } from "@/test/bluesky-post";

const item = (rkey: string, text: string) =>
  makeItem({ uri: `at://did:plc:test/app.bsky.feed.post/${rkey}`, text }, "accountExplore");

describe("palindromeStats", () => {
  test("counts palindromes and picks the longest one", () => {
    const stats = palindromeStats([
      item("1", "Level"),
      item("2", "A man, a plan, a canal: Panama"),
      item("3", "spoon"),
    ]);

    expect(stats.count).toBe(2);
    expect(stats.longest).toBe("A man, a plan, a canal: Panama");
  });

  test("counts letters, not characters", () => {
    // 5 characters but 3 letters, against a 5-letter word: character count
    // would tie and keep the first; letter count has to pick "Level"
    const stats = palindromeStats([item("1", "A!B!A"), item("2", "Level")]);

    expect(stats.longest).toBe("Level");
  });

  test("is empty without palindromes", () => {
    expect(palindromeStats([item("1", "spoon"), item("2", "fork")])).toEqual({
      count: 0,
      longest: null,
    });
  });

  test("keeps the first on a tie", () => {
    expect(palindromeStats([item("1", "Level"), item("2", "Radar")]).longest).toBe("Level");
  });
});
