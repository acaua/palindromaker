import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, test } from "vite-plus/test";

import { COMMUNITY_PACK } from "@/lib/community/challenges";
import {
  communityChallengeByNumber,
  communityPackSummary,
  latestCommunityChallenge,
  validateCommunityPack,
} from "@/lib/community/pack";
import type { CommunityChallenge, CommunityPack, CommunitySource } from "@/lib/community/types";

const EMPTY_PACK: CommunityPack = {
  version: 1,
  lastUpdated: "2026-12-14",
  challenges: [],
};

const byNumber = (number: number): CommunityChallenge => {
  const challenge = communityChallengeByNumber(COMMUNITY_PACK, number);
  if (!challenge) throw new Error(`missing community challenge #${number}`);
  return challenge;
};

const packWith = (challenges: readonly CommunityChallenge[]): CommunityPack => ({
  ...COMMUNITY_PACK,
  challenges,
});

const editChallenge = (number: number, patch: Partial<CommunityChallenge>): CommunityPack =>
  packWith(
    COMMUNITY_PACK.challenges.map((challenge) =>
      challenge.number === number ? { ...challenge, ...patch } : challenge,
    ),
  );

const RESGATES: ReadonlyArray<readonly [number, string]> = [
  [36, "https://bsky.app/profile/kalulak.bsky.social/post/3le6a4faiwk2y"],
  [44, "https://bsky.app/profile/ligaagil.bsky.social/post/3mffzssnozk2s"],
  [87, "https://bsky.app/profile/kalulak.bsky.social/post/3lf6nm5msos2r"],
  [123, "https://bsky.app/profile/ligaagil.bsky.social/post/3mn4hqwrnic2n"],
  [137, "https://bsky.app/profile/ligaagil.bsky.social/post/3mufuqeb34s2m"],
  [165, "https://bsky.app/profile/ligaagil.bsky.social/post/3moopdongx227"],
];

describe("seed pack", () => {
  test("is valid and carries unique, ordered numbers", () => {
    expect(validateCommunityPack(COMMUNITY_PACK)).toEqual([]);
    expect(COMMUNITY_PACK.version).toBe(1);
    expect(COMMUNITY_PACK.lastUpdated).toBe("2026-12-21");
    expect(COMMUNITY_PACK.nextExpected).toBe("2026-12-27");
    const numbers = COMMUNITY_PACK.challenges.map((challenge) => challenge.number);
    expect(new Set(numbers).size).toBe(numbers.length);
    expect(numbers).toEqual([36, 44, 87, 123, 137, 165, 293, 294]);
  });

  test("#293 carries the verified Bluesky announcement and schedule", () => {
    expect(byNumber(293)).toStrictEqual({
      number: 293,
      date: "2026-12-13",
      closesAt: "2026-12-13T23:59:00-03:00",
      curator: "liamg11t.bsky.social",
      announcement: "https://bsky.app/profile/liamg11t.bsky.social/post/3n4b2pxrbu224",
      tags: ["#desafiopalindromo293", "#palindromo"],
      source: "bluesky",
      verified: true,
    });
  });

  test("#294 carries the verified Bluesky announcement and schedule", () => {
    expect(byNumber(294)).toStrictEqual({
      number: 294,
      date: "2026-12-20",
      closesAt: "2026-12-20T23:59:00-03:00",
      curator: "edsonk77.bsky.social",
      announcement: "https://bsky.app/profile/edsonk77.bsky.social/post/3n4xtod2yac2g",
      tags: ["#desafiopalindromo294", "#palindromo"],
      source: "bluesky",
      verified: true,
    });
  });

  test("the six X-era resgates are closed, undated, and link-only", () => {
    expect(
      COMMUNITY_PACK.challenges.filter((challenge) => challenge.source === "x-resgate"),
    ).toHaveLength(6);
    for (const [number, announcement] of RESGATES) {
      expect(byNumber(number)).toStrictEqual({
        number,
        announcement,
        tags: [`#desafiopalindromo${number}`, "#palindromo"],
        status: "closed",
        source: "x-resgate",
        verified: true,
      });
      expect("date" in byNumber(number)).toBe(false);
      expect("closesAt" in byNumber(number)).toBe(false);
      expect("curator" in byNumber(number)).toBe(false);
      expect("results" in byNumber(number)).toBe(false);
    }
  });

  test("no challenge carries theme text", () => {
    for (const challenge of COMMUNITY_PACK.challenges) {
      expect("theme" in challenge).toBe(false);
      expect(Object.keys(challenge)).not.toContain("theme");
    }
  });

  test("every announcement is a valid https URL and every tag is a hashtag", () => {
    for (const challenge of COMMUNITY_PACK.challenges) {
      const announcement = new URL(challenge.announcement);
      expect(announcement.protocol).toBe("https:");
      expect(announcement.hostname).not.toBe("");
      if (challenge.results !== undefined) {
        expect(new URL(challenge.results).protocol).toBe("https:");
      }
      expect(challenge.tags.length).toBeGreaterThan(0);
      expect(challenge.tags).toContain(`#desafiopalindromo${challenge.number}`);
      expect(challenge.tags).toContain("#palindromo");
      for (const tag of challenge.tags) expect(tag).toMatch(/^#[^\s#]+$/);
    }
  });

  test("lookups and summary derive from the pack", () => {
    expect(latestCommunityChallenge(COMMUNITY_PACK)?.number).toBe(294);
    expect(latestCommunityChallenge(EMPTY_PACK)).toBeUndefined();
    expect(communityChallengeByNumber(COMMUNITY_PACK, 999)).toBeUndefined();
    expect(communityPackSummary(COMMUNITY_PACK)).toEqual({
      total: 8,
      verified: 8,
      lastNumber: 294,
    });
    expect(communityPackSummary(EMPTY_PACK)).toEqual({
      total: 0,
      verified: 0,
      lastNumber: null,
    });
    expect(communityPackSummary(packWith([{ ...byNumber(293), verified: false }]))).toEqual({
      total: 1,
      verified: 0,
      lastNumber: 293,
    });
  });
});

describe("validateCommunityPack", () => {
  test("rejects duplicate numbers", () => {
    expect(
      validateCommunityPack(packWith([...COMMUNITY_PACK.challenges, byNumber(293)])),
    ).toContain("duplicate challenge number #293");
  });

  test("rejects bad or non-https URLs", () => {
    expect(validateCommunityPack(editChallenge(293, { announcement: "not a url" }))).toContain(
      "#293 announcement must be an https URL",
    );
    expect(
      validateCommunityPack(
        editChallenge(293, { announcement: "http://bsky.app/profile/example/post/abc" }),
      ),
    ).toContain("#293 announcement must be an https URL");
    expect(
      validateCommunityPack(editChallenge(293, { results: "ftp://example.com/results" })),
    ).toContain("#293 results must be an https URL");
  });

  test("rejects an unknown source", () => {
    const badSource = {
      ...byNumber(293),
      source: "mastodon" as unknown as CommunitySource,
    };
    expect(validateCommunityPack(packWith([badSource]))).toContain(
      '#293 has unknown source "mastodon"',
    );
  });

  test("rejects a theme field and other unknown fields", () => {
    const withTheme = { ...byNumber(293), theme: "anything" };
    expect(validateCommunityPack(packWith([withTheme]))).toContain(
      '#293 has unknown field "theme"',
    );
    expect(validateCommunityPack({ ...COMMUNITY_PACK, updatedAt: "2026-12-14" })).toContain(
      'pack has unknown field "updatedAt"',
    );
  });

  test("requires an explicit status when there is no schedule", () => {
    const undated: CommunityChallenge = {
      number: 999,
      announcement: "https://bsky.app/profile/example.bsky.social/post/abc",
      tags: ["#desafiopalindromo999"],
      source: "community-export",
      verified: true,
    };
    expect(validateCommunityPack(packWith([undated]))).toContain(
      "#999 needs date, closesAt, or an explicit status",
    );
  });

  test("rejects malformed dates, statuses, tags, and pack metadata", () => {
    expect(validateCommunityPack(editChallenge(293, { date: "2026-02-31" }))).toContain(
      "#293 date must be a YYYY-MM-DD date",
    );
    expect(
      validateCommunityPack(editChallenge(293, { closesAt: "2026-12-13T23:59:00" })),
    ).toContain("#293 closesAt must be an ISO timestamp with a timezone");
    expect(
      validateCommunityPack(editChallenge(293, { closesAt: "2026-12-12T23:59:00-03:00" })),
    ).toContain("#293 closesAt must not be before the challenge date");
    expect(validateCommunityPack(editChallenge(293, { tags: [] }))).toContain(
      "#293 tags must be a non-empty array of hashtags",
    );
    expect(validateCommunityPack(editChallenge(293, { tags: ["#one", "#one"] }))).toContain(
      "#293 tags must not repeat",
    );
    expect(
      validateCommunityPack(
        editChallenge(293, { status: "paused" as unknown as CommunityChallenge["status"] }),
      ),
    ).toContain("#293 status must be upcoming, open, or closed");
    expect(validateCommunityPack(editChallenge(293, { curator: "  " }))).toContain(
      "#293 curator must be a non-empty string",
    );
    expect(validateCommunityPack({ ...COMMUNITY_PACK, version: 2 })).toContain(
      "pack.version must be 1",
    );
    expect(validateCommunityPack({ ...COMMUNITY_PACK, lastUpdated: "14/12/2026" })).toContain(
      "pack.lastUpdated must be a YYYY-MM-DD date",
    );
    expect(validateCommunityPack({ ...COMMUNITY_PACK, nextExpected: "soon" })).toContain(
      "pack.nextExpected must be a YYYY-MM-DD date",
    );
    expect(validateCommunityPack(null)).toEqual(["pack must be an object"]);
    expect(validateCommunityPack({ ...COMMUNITY_PACK, challenges: "none" })).toContain(
      "pack.challenges must be an array",
    );
  });
});

describe("community pack CSV generation", () => {
  const scriptPath = fileURLToPath(new URL("../../../scripts/community-pack.mjs", import.meta.url));
  const generatedPath = fileURLToPath(
    new URL("../../../src/lib/community/challenges.ts", import.meta.url),
  );
  const runScript = (...args: string[]): string =>
    execFileSync(process.execPath, [scriptPath, ...args], { encoding: "utf8" });

  test("generates the committed module deterministically", () => {
    const first = runScript("--stdout");
    const second = runScript("--stdout");
    expect(first).toBe(second);
    expect(readFileSync(generatedPath, "utf8")).toBe(first);
    expect(runScript("--check")).toContain("up to date");
  });
});
