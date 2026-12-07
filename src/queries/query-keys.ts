import type { SearchSort } from "@/lib/bluesky-api";

// One key builder per resource, taking the input as nullable: null is the
// idle key, so a hook cannot pair a real key with an enabled flag that
// disagrees with it.
export const blueskyKeys = {
  handle: (handle: string | null) =>
    ["bluesky", "handle", handle === null ? "idle" : handle.toLowerCase()] as const,
  post: (uri: string | null) => ["bluesky", "post", uri ?? "idle"] as const,
  search: (tags: readonly string[], sort: SearchSort) =>
    ["bluesky", "search", sort, [...tags]] as const,
  authorFeed: (actor: string | null) => ["bluesky", "author-feed", actor ?? "idle"] as const,
  thread: (uri: string | null) => ["bluesky", "thread", uri ?? "idle"] as const,
};

export const dictionaryKey = (language: string) => ["dictionary", language] as const;
