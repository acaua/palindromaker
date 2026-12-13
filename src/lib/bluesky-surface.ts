import type { BlueskyPost } from "@/lib/bluesky-api";
import type { ModerationMode } from "@/lib/bluesky-moderation";
import { describePost } from "@/lib/bluesky-post-view";
import type { PostView } from "@/lib/bluesky-post-view";
import { isTaggedWith } from "@/lib/bluesky-tags";

// The surfaces a Bluesky post is shown on. A surface owns the two questions a
// caller used to answer itself: which posts it lists (its moderation mode and
// its inclusion rule) and what each listed post shows (a Post view). The
// components below this module render a listed post; they never choose a
// moderation mode. CONTEXT.md: "moderation belongs to the surface".
export type SurfaceName = "hashtagExplore" | "accountExplore" | "reader" | "thread";

// only these surfaces list posts; the reader opens one post at a time, so a
// listing rule for it would have no caller
export type ListingSurface = Exclude<SurfaceName, "reader">;

// a post together with the view the surface presents it with: computed once
// by whoever lists the post, so a card does not moderate and extract again
export interface SurfacePost {
  post: BlueskyPost;
  view: PostView;
}

export interface SurfaceContext {
  // the tags the hashtag search ran; a result is listed only when it actually
  // carries one of them (Bluesky search matches substrings)
  tags?: readonly string[];
}

interface SurfaceRule {
  // the cheap check before the Post view, which extracts the palindrome and
  // splits the text: a result the surface will not list should not pay that
  candidate?: (post: BlueskyPost, context: SurfaceContext) => boolean;
  includes: (post: BlueskyPost, view: PostView) => boolean;
}

const MODES: Record<SurfaceName, ModerationMode> = {
  hashtagExplore: "hashtagExplore",
  accountExplore: "accountExplore",
  reader: "loggedOut",
  thread: "loggedOut",
};

const LISTING_SURFACES: Record<ListingSurface, SurfaceRule> = {
  // the result must really carry the tag the search ran for; content labels
  // (post and self-record) match the reader's, so a restricted post cannot
  // slip into the list only to lose its palindrome when opened
  hashtagExplore: {
    candidate: (post, context) => !context.tags || isTaggedWith(post, context.tags),
    includes: (_post, view) => !view.restricted,
  },
  // account-owned posts with a palindrome; adult and profile-wide labels do
  // not suppress the account, but access labels still restrict a record
  accountExplore: {
    includes: (_post, view) => !view.restricted && view.palindrome !== null,
  },
  // the replies of a post the reader opened: the same logged-out moderation
  // the reply would get when opened on its own, so the section and its reader
  // cannot disagree about one reply
  thread: {
    includes: (_post, view) => !view.restricted && view.palindrome !== null,
  },
};

// the view of one post on one surface, restricted or not. The reader lists
// every post it opens; restriction only withholds its palindrome.
export const surfaceView = (post: BlueskyPost, surface: SurfaceName): SurfacePost => ({
  post,
  view: describePost(post, MODES[surface]),
});

export interface SurfaceListing {
  items: SurfacePost[];
  // every post the surface considered was restricted: what account Explore
  // explains when the list comes out empty
  allRestricted: boolean;
  // how many considered posts were withheld for moderation; a listing that
  // reports what it hid cannot silently look complete
  restricted: number;
}

// the posts a surface lists, each with the view it shows. Extraction and
// moderation run once per considered post, after the cheap candidate check.
export const surfaceListing = (
  posts: readonly BlueskyPost[],
  surface: ListingSurface,
  context: SurfaceContext = {},
): SurfaceListing => {
  const rule = LISTING_SURFACES[surface];
  const items: SurfacePost[] = [];
  let considered = 0;
  let restricted = 0;

  for (const post of posts) {
    if (rule.candidate && !rule.candidate(post, context)) continue;
    considered += 1;
    const view = describePost(post, MODES[surface]);
    if (view.restricted) restricted += 1;
    if (rule.includes(post, view)) items.push({ post, view });
  }

  return {
    items,
    allRestricted: considered > 0 && restricted === considered,
    restricted,
  };
};
