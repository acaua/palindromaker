import { describe, expect, test } from "vite-plus/test";

import { COMMUNITY_PACK } from "@/lib/community/challenges";
import { communityChallengeByNumber } from "@/lib/community/pack";
import {
  communityStatus,
  isCommunityPackStale,
  nextCommunityBoundary,
  nextCommunityPackBoundary,
} from "@/lib/community/status";
import type { CommunityChallenge } from "@/lib/community/types";

const byNumber = (number: number): CommunityChallenge => {
  const challenge = communityChallengeByNumber(COMMUNITY_PACK, number);
  if (!challenge) throw new Error(`missing community challenge #${number}`);
  return challenge;
};

const challenge293 = byNumber(293);
const resgate36 = byNumber(36);
const at = (iso: string): Date => new Date(iso);

describe("communityStatus", () => {
  test("#293 is open during the São Paulo challenge day", () => {
    expect(communityStatus(challenge293, at("2026-12-13T12:00:00-03:00"))).toBe("open");
    expect(communityStatus(challenge293, at("2026-12-13T00:00:00-03:00"))).toBe("open");
    expect(communityStatus(challenge293, Date.parse("2026-12-13T12:00:00-03:00"))).toBe("open");
  });

  test("#293 is closed after closesAt", () => {
    expect(communityStatus(challenge293, at("2026-12-14T00:01:00-03:00"))).toBe("closed");
    expect(communityStatus(challenge293, at("2026-12-13T23:59:00-03:00"))).toBe("closed");
  });

  test("#293 is upcoming before its São Paulo midnight start", () => {
    expect(communityStatus(challenge293, at("2026-12-12T23:59:59-03:00"))).toBe("upcoming");
  });

  test("a manual status overrides the dates and makes undated entries valid", () => {
    expect(
      communityStatus({ ...challenge293, status: "closed" }, at("2026-12-13T12:00:00-03:00")),
    ).toBe("closed");
    expect(communityStatus(resgate36, at("2026-12-13T12:00:00-03:00"))).toBe("closed");
  });

  test("an entry with no date, closesAt, or status is rejected", () => {
    const undated: CommunityChallenge = {
      number: 999,
      announcement: "https://bsky.app/profile/example.bsky.social/post/abc",
      tags: ["#desafiopalindromo999"],
      source: "community-export",
      verified: true,
    };
    expect(() => communityStatus(undated, at("2026-12-13T12:00:00-03:00"))).toThrow(
      /needs a date, closesAt, or an explicit status/,
    );
  });

  test("a date-only entry stays open after its start; a closesAt-only entry still closes", () => {
    const dateOnly: CommunityChallenge = { ...challenge293, closesAt: undefined };
    expect(communityStatus(dateOnly, at("2026-12-12T23:59:59-03:00"))).toBe("upcoming");
    expect(communityStatus(dateOnly, at("2026-12-20T12:00:00-03:00"))).toBe("open");

    const closesOnly: CommunityChallenge = { ...challenge293, date: undefined };
    expect(communityStatus(closesOnly, at("2026-12-13T12:00:00-03:00"))).toBe("open");
    expect(communityStatus(closesOnly, at("2026-12-13T23:59:00-03:00"))).toBe("closed");
  });
});

describe("nextCommunityBoundary", () => {
  test("before the start, returns the São Paulo midnight start", () => {
    const boundary = nextCommunityBoundary(
      challenge293,
      COMMUNITY_PACK.nextExpected,
      at("2026-12-12T12:00:00-03:00"),
    );
    expect(boundary?.toISOString()).toBe("2026-12-13T03:00:00.000Z");
  });

  test("while open, returns closesAt", () => {
    const boundary = nextCommunityBoundary(
      challenge293,
      COMMUNITY_PACK.nextExpected,
      at("2026-12-13T12:00:00-03:00"),
    );
    expect(boundary?.toISOString()).toBe("2026-12-14T02:59:00.000Z");
  });

  test("at the start instant, skips the past start and returns closesAt", () => {
    const boundary = nextCommunityBoundary(
      challenge293,
      COMMUNITY_PACK.nextExpected,
      at("2026-12-13T00:00:00-03:00"),
    );
    expect(boundary?.toISOString()).toBe("2026-12-14T02:59:00.000Z");
  });

  test("after closing, returns the end of the nextExpected day", () => {
    const boundary = nextCommunityBoundary(
      challenge293,
      COMMUNITY_PACK.nextExpected,
      at("2026-12-14T00:01:00-03:00"),
    );
    expect(boundary?.toISOString()).toBe("2026-12-28T03:00:00.000Z");
    expect(
      nextCommunityBoundary(
        challenge293,
        COMMUNITY_PACK.nextExpected,
        at("2026-12-13T23:59:00-03:00"),
      )?.toISOString(),
    ).toBe("2026-12-28T03:00:00.000Z");
  });

  test("a resgate with only nextExpected waits for the stale boundary", () => {
    const boundary = nextCommunityBoundary(
      resgate36,
      COMMUNITY_PACK.nextExpected,
      at("2026-12-14T00:01:00-03:00"),
    );
    expect(boundary?.toISOString()).toBe("2026-12-28T03:00:00.000Z");
  });

  test("a manual status skips the date boundaries and waits only for nextExpected", () => {
    const manual: CommunityChallenge = { ...challenge293, status: "closed" };
    expect(
      nextCommunityBoundary(
        manual,
        COMMUNITY_PACK.nextExpected,
        at("2026-12-12T12:00:00-03:00"),
      )?.toISOString(),
    ).toBe("2026-12-28T03:00:00.000Z");
    expect(nextCommunityBoundary(manual, undefined, at("2026-12-12T12:00:00-03:00"))).toBeNull();
  });

  test("returns null when nothing future is scheduled", () => {
    expect(
      nextCommunityBoundary(challenge293, undefined, at("2026-12-14T00:01:00-03:00")),
    ).toBeNull();
    expect(nextCommunityBoundary(resgate36, undefined, at("2026-12-14T00:01:00-03:00"))).toBeNull();
  });
});

describe("pack staleness and boundaries", () => {
  test("turns stale after the nextExpected day has fully passed in São Paulo", () => {
    expect(isCommunityPackStale(COMMUNITY_PACK, at("2026-12-27T23:59:59-03:00"))).toBe(false);
    expect(isCommunityPackStale(COMMUNITY_PACK, at("2026-12-28T00:00:00-03:00"))).toBe(true);
    expect(
      isCommunityPackStale(
        { ...COMMUNITY_PACK, nextExpected: undefined },
        at("2027-01-01T00:00:00-03:00"),
      ),
    ).toBe(false);
  });

  test("picks the earliest boundary across every challenge and staleness", () => {
    expect(
      nextCommunityPackBoundary(COMMUNITY_PACK, at("2026-12-12T12:00:00-03:00"))?.toISOString(),
    ).toBe("2026-12-13T03:00:00.000Z");
    expect(
      nextCommunityPackBoundary(COMMUNITY_PACK, at("2026-12-13T12:00:00-03:00"))?.toISOString(),
    ).toBe("2026-12-14T02:59:00.000Z");
    expect(
      nextCommunityPackBoundary(COMMUNITY_PACK, at("2026-12-14T00:01:00-03:00"))?.toISOString(),
    ).toBe("2026-12-20T03:00:00.000Z");
    expect(
      nextCommunityPackBoundary(COMMUNITY_PACK, at("2026-12-21T00:01:00-03:00"))?.toISOString(),
    ).toBe("2026-12-28T03:00:00.000Z");
  });

  test("a pack without challenges still schedules its staleness boundary", () => {
    const empty = { ...COMMUNITY_PACK, challenges: [] };
    expect(nextCommunityPackBoundary(empty, at("2026-12-14T00:01:00-03:00"))?.toISOString()).toBe(
      "2026-12-28T03:00:00.000Z",
    );
    expect(
      nextCommunityPackBoundary(
        { ...empty, nextExpected: undefined },
        at("2026-12-14T00:01:00-03:00"),
      ),
    ).toBeNull();
  });
});
