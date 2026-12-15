import { parsePostInput } from "@/lib/bluesky-post";
import type { PostRef } from "@/lib/bluesky-post";
import type { CommunityChallenge } from "@/lib/community/types";

// The announcement is a Bluesky post URL (handle-based in the pack). Parsing
// reuses the app's one post-input reader; anything else has no embed and the
// external announcement link remains the fallback.
export const communityAnnouncementRef = (
  challenge: Pick<CommunityChallenge, "announcement">,
): PostRef | null => parsePostInput(challenge.announcement);
