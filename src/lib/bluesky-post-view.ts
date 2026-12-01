import type { BlueskyPost } from "@/lib/bluesky-api";
import { isRestrictedPost } from "@/lib/bluesky-moderation";
import type { ModerationMode } from "@/lib/bluesky-moderation";
import { splitAnnotations } from "@/lib/bluesky-text";
import type { TextSegment } from "@/lib/bluesky-text";
import { extractPalindrome } from "@/lib/palindrome-extract";

export interface PostView {
  restricted: boolean;
  palindrome: string | null;
  segments: TextSegment[];
}

// The one derivation of what a post displays: restricted wins over extracted,
// and the text is split for the card. A surface builds this once per listed
// post (src/lib/bluesky-surface.ts) and hands the same view to the card; the
// reader asks for its own single post the same way.
export const describePost = (post: BlueskyPost, mode: ModerationMode = "loggedOut"): PostView => {
  const restricted = isRestrictedPost(post, mode);
  return {
    restricted,
    palindrome: restricted ? null : extractPalindrome(post.text, post.facetRanges),
    segments: splitAnnotations(post.text, post.facetRanges),
  };
};
