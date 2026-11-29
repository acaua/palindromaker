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
export type SurfaceName = "hashtagExplore" | "accountExplore" | "reader";

// a post together with the view the surface presents it with: computed once
// by whoever lists the post, so a card does not moderate and extract again
export interface SurfacePost {
  post: BlueskyPost;
  view: PostView;
}

export interface SurfaceContext {
  // the palette of tags the hashtag search ran; a result is listed only when
  // it actually carries one of them (Bluesky search matches substrings)
  tags?: readonly string[];
}

interface SurfaceRule {
  mode: ModerationMode;
  includes: (post: BlueskyPost, view: PostView, context: SurfaceContext) => boolean;
}

const SURFACES: Record<SurfaceName, SurfaceRule> = {
  // the legacy filter: post labels only, and the result must really carry the
  // tag the search ran for
  hashtagExplore: {
    mode: "hashtagExplore",
    includes: (post, view, context) =>
      !view.restricted && (context.tags ? isTaggedWith(post, context.tags) : true),
  },
  // account-owned posts with a palindrome; adult and profile-wide labels do
  // not suppress the account, but access labels still restrict a record
  accountExplore: {
    mode: "accountExplore",
    includes: (_post, view) => !view.restricted && view.palindrome !== null,
  },
  // the logged-out reader lists every post it opens; a Restricted post still
  // opens, and restriction only withholds its palindrome (see surfaceView)
  reader: {
    mode: "loggedOut",
    includes: () => true,
  },
};

// the view of one post on one surface, restricted or not
export const surfaceView = (post: BlueskyPost, surface: SurfaceName): SurfacePost => ({
  post,
  view: describePost(post, SURFACES[surface].mode),
});

export interface SurfaceListing {
  items: SurfacePost[];
  // every post considered was restricted: what the account surface explains
  // when the list comes out empty
  allRestricted: boolean;
}

// the posts a surface lists, each with the view it shows. Extraction and
// moderation run once per post, here, instead of once when filtering and
// again when rendering.
export const surfaceListing = (
  posts: readonly BlueskyPost[],
  surface: SurfaceName,
  context: SurfaceContext = {},
): SurfaceListing => {
  const rule = SURFACES[surface];
  const items: SurfacePost[] = [];
  let allRestricted = posts.length > 0;

  for (const post of posts) {
    const view = describePost(post, rule.mode);
    if (!view.restricted) allRestricted = false;
    if (rule.includes(post, view, context)) items.push({ post, view });
  }

  return { items, allRestricted };
};
