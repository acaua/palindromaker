import { describe, expect, test } from "vite-plus/test";

import { COMMUNITY_PACK } from "@/lib/community/challenges";
import { communityChallengeByNumber } from "@/lib/community/pack";
import {
  displayTags,
  formatCommunityDay,
  formatCommunityInstant,
} from "@/lib/community/presentation";
import type { CommunityChallenge } from "@/lib/community/types";

const byNumber = (number: number): CommunityChallenge => {
  const challenge = communityChallengeByNumber(COMMUNITY_PACK, number);
  if (!challenge) throw new Error(`missing community challenge #${number}`);
  return challenge;
};

describe("displayTags", () => {
  test("keeps the numbered tag while a challenge is upcoming or open", () => {
    const opened = byNumber(293);
    expect(displayTags(opened, "upcoming")).toEqual(["#desafiopalindromo293", "#palindromo"]);
    expect(displayTags(opened, "open")).toEqual(["#desafiopalindromo293", "#palindromo"]);
  });

  test("drops only the numbered tag once a challenge is closed", () => {
    expect(displayTags(byNumber(293), "closed")).toEqual(["#palindromo"]);
    expect(displayTags(byNumber(36), "closed")).toEqual(["#palindromo"]);
  });
});

describe("community date formatting", () => {
  test("formats a day in São Paulo time", () => {
    expect(formatCommunityDay("2026-12-13", "en")).toContain("2026");
    expect(formatCommunityDay("2026-12-13", "pt")).toContain("2026");
    expect(formatCommunityDay("not-a-day", "en")).toBe("");
  });

  test("formats a closing instant in São Paulo time", () => {
    const formatted = formatCommunityInstant("2026-12-13T23:59:00-03:00", "en");
    expect(formatted).toContain("2026");
    expect(formatted).toContain("11:59");
    expect(formatCommunityInstant("not-an-instant", "en")).toBe("");
  });
});
