import { describe, expect, test } from "vite-plus/test";

import { COMMUNITY_PACK } from "@/lib/community/challenges";
import { communityAnnouncementRef } from "@/lib/community/embed";

describe("communityAnnouncementRef", () => {
  test("every seeded announcement parses as a Bluesky post reference", () => {
    for (const challenge of COMMUNITY_PACK.challenges) {
      expect(communityAnnouncementRef(challenge)).not.toBeNull();
    }
  });

  test("reads the handle and rkey from #293", () => {
    const opened = COMMUNITY_PACK.challenges.find((challenge) => challenge.number === 293);
    if (!opened) throw new Error("missing community challenge #293");
    expect(communityAnnouncementRef(opened)).toEqual({
      kind: "handle",
      handle: "liamg11t.bsky.social",
      rkey: "3n4b2pxrbu224",
    });
  });

  test("rejects a URL that is not a Bluesky post", () => {
    expect(communityAnnouncementRef({ announcement: "https://example.com/post/1" })).toBeNull();
  });
});
