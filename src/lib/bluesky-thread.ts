import type { BlueskyPost } from "@/lib/bluesky-api";
import type { SurfacePost } from "@/lib/bluesky-surface";
import { surfaceListing } from "@/lib/bluesky-surface";
import { isLetter, normalizeText } from "@/lib/check-palindrome";

// The section shows the best few; the heading still reports the true count,
// so a long thread is summarised rather than dumped under the reader.
export const THREAD_LIST_LIMIT = 5;

// One shown palindrome and the reply it is shown on. Extends the surface's
// pair so the row renders the same view the filter approved.
export interface ThreadPalindrome extends SurfacePost {
  // other replies carrying the same palindrome; the collapsed row keeps the
  // best-engaged copy and says how many more posted it ("also posted 3×")
  alsoPosted: number;
}

export interface ThreadPalindromes {
  items: ThreadPalindrome[];
  // distinct palindromes found, before the display cap
  total: number;
  // replies withheld by moderation
  hidden: number;
  // replies read at all (the transport's flattening cap may have cut the tree)
  replies: number;
  truncated: boolean;
}

// The identity of a palindrome for collapsing: its letters, normalized the
// way the checker normalizes, so punctuation and accents cannot make the same
// palindrome look like two.
const letterKey = (text: string): string =>
  Array.from(normalizeText(text)).filter(isLetter).join("");

// A label-sized slice of a palindrome: whitespace collapsed, capped by code
// point so an astral letter is never split, with an ellipsis when cut. Only
// for accessible names — the row itself always shows the whole thing.
export const palindromeExcerpt = (text: string, limit = 40): string => {
  const collapsed = text.replace(/\s+/g, " ").trim();
  const characters = Array.from(collapsed);
  if (characters.length <= limit) return collapsed;
  return `${characters.slice(0, limit - 1).join("")}…`;
};

const engagement = (post: BlueskyPost): number =>
  post.likeCount + post.repostCount + post.replyCount;

interface Candidate {
  item: SurfacePost;
  letters: number;
  engagement: number;
  alsoPosted: number;
}

// The palindromes among a post's replies. Moderation runs first (through the
// thread surface), then duplicates collapse, then the survivors sort: longest
// first, then the most engaged, then URI so the order is deterministic.
export const threadPalindromes = (
  posts: readonly BlueskyPost[],
  { truncated = false, limit = THREAD_LIST_LIMIT }: { truncated?: boolean; limit?: number } = {},
): ThreadPalindromes => {
  const listing = surfaceListing(posts, "thread");
  const candidates = new Map<string, Candidate>();

  for (const item of listing.items) {
    const palindrome = item.view.palindrome;
    if (palindrome === null) continue;
    const key = letterKey(palindrome);
    const letters = Array.from(key).length;
    const score = engagement(item.post);
    const existing = candidates.get(key);
    if (!existing) {
      candidates.set(key, { item, letters, engagement: score, alsoPosted: 0 });
      continue;
    }
    existing.alsoPosted += 1;
    if (score > existing.engagement) {
      existing.item = item;
      existing.engagement = score;
    }
  }

  const ordered = [...candidates.values()].sort(
    (left, right) =>
      right.letters - left.letters ||
      right.engagement - left.engagement ||
      (left.item.post.uri < right.item.post.uri
        ? -1
        : left.item.post.uri > right.item.post.uri
          ? 1
          : 0),
  );

  return {
    items: ordered.slice(0, limit).map(({ item, alsoPosted }) => ({
      ...item,
      alsoPosted,
    })),
    total: ordered.length,
    hidden: listing.restricted,
    replies: posts.length,
    truncated,
  };
};
