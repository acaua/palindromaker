import { BSKY_API, atUriFor, parseAtUri } from "@/lib/bluesky-post";
import { anySignal } from "@/lib/abort-signal";
import type { FacetRange } from "@/lib/annotated-text";
import { isDidAccount, isHandleAccount } from "@/lib/bluesky-account";
import { activeLabels, authorLabelValues, recordLabelValues } from "@/lib/bluesky-labels";
import { asRecord, asString } from "@/lib/json";
import { sharedRequest } from "@/lib/shared-request";

export interface BlueskyAuthor {
  did: string;
  handle: string;
  displayName?: string;
  accountLabels: readonly string[];
  profileLabels: readonly string[];
}

export interface BlueskyPost {
  uri: string;
  cid: string;
  text: string;
  facetRanges: readonly FacetRange[];
  tags: readonly string[];
  labels: readonly string[];
  recordLabels: readonly string[];
  author: BlueskyAuthor;
  createdAt: string;
  likeCount: number;
  repostCount: number;
  replyCount: number;
}

export interface BlueskyAuthorFeedPage {
  posts: readonly BlueskyPost[];
  cursor: string | null;
}

export type SearchSort = "top" | "latest";

// A merged tag search can succeed for some spellings and fail for others.
// `failed` is how many queries did not answer; a throttled one also carries
// the cooldown deadline so the surface can hold its retry.
export interface SearchPartial {
  failed: number;
  rateLimited: boolean;
  retryAt?: number;
}

export type ApiFailureReason = "notFound" | "rateLimited" | "badRequest" | "error" | "offline";

export type ApiResult<T> = { ok: true; value: T; partial?: SearchPartial } | ApiFailure;

export type ApiFailure = {
  ok: false;
  reason: ApiFailureReason;
  retryAt?: number;
};

export class BlueskyRequestError extends Error {
  constructor(
    public readonly reason: ApiFailureReason,
    public readonly retryAt?: number,
  ) {
    super(`Bluesky request failed: ${reason}`);
    this.name = "BlueskyRequestError";
  }
}

export const unwrapApiResult = <T>(result: ApiResult<T>): T => {
  if (!result.ok) throw new BlueskyRequestError(result.reason, result.retryAt);
  return result.value;
};

const malformedOrError = (response: Response): ApiFailure =>
  response.status === 400 ? { ok: false, reason: "badRequest" } : { ok: false, reason: "error" };

const httpFailure = (response: Response): ApiFailure =>
  response.status === 404 ? { ok: false, reason: "notFound" } : malformedOrError(response);

const resolveHandleFailure = (response: Response): ApiFailure =>
  response.status === 400 ? { ok: false, reason: "notFound" } : httpFailure(response);

const searchFailure = (response: Response): ApiFailure =>
  response.status === 403 || response.status === 429
    ? { ok: false, reason: "rateLimited" }
    : malformedOrError(response);

export const SEARCH_LIMIT = 100;

const asNumber = (value: unknown): number => (typeof value === "number" ? value : 0);

export const mapPost = (
  view: unknown,
  expected?: { did: string; rkey: string },
): BlueskyPost | null => {
  const post = asRecord(view);
  const author = asRecord(post?.author);
  const rec = asRecord(post?.record);
  const rawUri = asString(post?.uri);
  const text = asString(rec?.text);
  const parsed = rawUri ? parseAtUri(rawUri) : null;
  const did = asString(author?.did);
  const handle = asString(author?.handle);
  if (
    !post ||
    !author ||
    !rec ||
    !rawUri ||
    !parsed ||
    !did ||
    !isDidAccount(did) ||
    text === undefined
  ) {
    return null;
  }
  if (!isDidAccount(parsed.authority) && !isHandleAccount(parsed.authority)) return null;
  if (isDidAccount(parsed.authority) && parsed.authority !== did) return null;
  if (isHandleAccount(parsed.authority) && parsed.authority.toLowerCase() !== handle?.toLowerCase())
    return null;
  if (expected && (expected.did !== did || expected.rkey !== parsed.rkey)) return null;

  const uri = atUriFor(did, parsed.rkey);
  const facetRanges: FacetRange[] = [];
  const tags = new Set<string>();
  if (Array.isArray(rec.facets)) {
    for (const facet of rec.facets) {
      const index = asRecord(asRecord(facet)?.index);
      const byteStart = index?.byteStart;
      const byteEnd = index?.byteEnd;
      if (typeof byteStart === "number" && typeof byteEnd === "number") {
        facetRanges.push({ byteStart, byteEnd });
      }
      const features = asRecord(facet)?.features;
      if (Array.isArray(features)) {
        for (const feature of features) {
          const tag = asString(asRecord(feature)?.tag);
          if (tag) tags.add(tag);
        }
      }
    }
  }

  const cid = asString(post.cid) ?? "";
  const authorLabels = authorLabelValues(author.labels, did);
  return {
    uri,
    cid,
    text,
    facetRanges,
    tags: [...tags],
    labels: activeLabels(post.labels, [rawUri, uri], cid),
    recordLabels: recordLabelValues(rec.labels),
    author: {
      did,
      handle: handle ?? did,
      displayName: asString(author.displayName),
      accountLabels: authorLabels.accountLabels,
      profileLabels: authorLabels.profileLabels,
    },
    createdAt: asString(rec.createdAt) ?? "",
    likeCount: asNumber(post.likeCount),
    repostCount: asNumber(post.repostCount),
    replyCount: asNumber(post.replyCount),
  };
};

const RATE_LIMIT_TTL = 60_000;
export const RATE_LIMIT_SECONDS = RATE_LIMIT_TTL / 1000;
// a session can touch many searches/threads/feeds; expired keys are useless
// and an unbounded map is a leak
const RATE_LIMIT_MAX_ENTRIES = 100;
const rateLimitUntil = new Map<string, number>();

const pruneRateLimits = (): void => {
  const now = Date.now();
  for (const [key, retryAt] of rateLimitUntil) {
    if (retryAt <= now) rateLimitUntil.delete(key);
  }
  while (rateLimitUntil.size >= RATE_LIMIT_MAX_ENTRIES) {
    const oldest = rateLimitUntil.keys().next().value;
    if (oldest === undefined) break;
    rateLimitUntil.delete(oldest);
  }
};

const rateLimitFailure = (key: string): ApiFailure | null => {
  const retryAt = rateLimitUntil.get(key);
  if (retryAt === undefined) return null;
  if (Date.now() < retryAt) return { ok: false, reason: "rateLimited", retryAt };
  rateLimitUntil.delete(key);
  return null;
};

const rememberRateLimit = (key: string): number => {
  pruneRateLimits();
  const retryAt = Date.now() + RATE_LIMIT_TTL;
  rateLimitUntil.set(key, retryAt);
  return retryAt;
};

export const clearBlueskyRateLimits = (): void => {
  rateLimitUntil.clear();
};

// what a network-level failure reads as: the transport cannot tell a
// refused connection from a broken one, but the browser can say the
// network is gone, and that failure gets its own wording on every
// surface instead of reading like a server error
const networkFailureReason = (): ApiFailureReason => {
  if (typeof navigator === "undefined") return "error";
  return navigator.onLine === false ? "offline" : "error";
};

// A stalled read used to leave the surface on "loading" until the browser
// gave up. Ten seconds is generous for these small requests; the timeout
// abort is not the caller's abort, so it falls through to the ordinary
// error/offline mapping instead of being mistaken for a cancelled consumer.
export const REQUEST_TIMEOUT_MS = 10_000;

export const requestSignal = (
  signal?: AbortSignal,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): AbortSignal =>
  signal ? anySignal([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs);

export const fetchPost = async (
  uri: string,
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<ApiResult<BlueskyPost>> => {
  const requested = parseAtUri(uri);
  if (!requested || !isDidAccount(requested.authority)) return { ok: false, reason: "badRequest" };
  try {
    const response = await fetchImpl(
      `${BSKY_API}/app.bsky.feed.getPosts?uris=${encodeURIComponent(uri)}`,
      { signal: requestSignal(signal) },
    );
    if (!response.ok) return httpFailure(response);
    const body = asRecord(await response.json());
    const posts = Array.isArray(body?.posts) ? body.posts : [];
    const post = mapPost(posts[0], { did: requested.authority, rkey: requested.rkey });
    if (!post) return { ok: false, reason: "notFound" };
    return { ok: true, value: post };
  } catch (error) {
    if (signal?.aborted) throw error;
    return { ok: false, reason: networkFailureReason() };
  }
};

// How many levels of replies the thread view reads. Two covers the direct
// replies and the "replying to my own palindrome" chains one level deeper;
// the API has no limit parameter, so the flattening caps are the real guard.
export const THREAD_DEPTH = 2;
export const THREAD_NODE_LIMIT = 300;
// Readable replies are capped above, but a payload can be mostly blocked or
// deleted nodes: the visit cap is what bounds the walk itself.
export const THREAD_VISIT_LIMIT = 600;

export interface BlueskyThreadPage {
  replies: readonly BlueskyPost[];
  // a flattening cap cut the tree short; the section says so rather than
  // pretend it read everything
  truncated: boolean;
}

const errorCode = async (response: Response): Promise<string | null> => {
  try {
    return asString(asRecord(await response.json())?.error) ?? null;
  } catch {
    // an empty or non-JSON error body still has to map to a reason
    return null;
  }
};

// The lexicon declares exactly one error for this endpoint: NotFound, for a
// post that vanished between the reader's first fetch and this one. Big
// threads are not an error — the AppView silently clamps their depth — so no
// other 400 gets a special meaning here.
const threadFailure = async (response: Response): Promise<ApiFailure> => {
  if (response.status === 403 || response.status === 429) {
    return { ok: false, reason: "rateLimited" };
  }
  if (response.status === 400) {
    const code = await errorCode(response);
    return { ok: false, reason: code === "NotFound" ? "notFound" : "badRequest" };
  }
  return httpFailure(response);
};

const requestThreadReplies = async (
  uri: string,
  fetchImpl: typeof fetch,
  signal: AbortSignal,
): Promise<ApiResult<BlueskyThreadPage>> => {
  const parsed = parseAtUri(uri);
  if (!parsed || !isDidAccount(parsed.authority)) return { ok: false, reason: "badRequest" };
  const key = `thread|${uri}`;
  const limited = rateLimitFailure(key);
  if (limited) return limited;
  try {
    const params = new URLSearchParams({
      uri,
      depth: String(THREAD_DEPTH),
      parentHeight: "0",
    });
    const response = await fetchImpl(
      `${BSKY_API}/app.bsky.feed.getPostThread?${params.toString()}`,
      { signal: requestSignal(signal) },
    );
    if (!response.ok) {
      const result = await threadFailure(response);
      if (result.reason === "rateLimited") return { ...result, retryAt: rememberRateLimit(key) };
      return result;
    }
    const body = asRecord(await response.json());
    const thread = asRecord(body?.thread);
    const pending: unknown[] = Array.isArray(thread?.replies) ? [...thread.replies] : [];
    const replies: BlueskyPost[] = [];
    const seen = new Set<string>();
    let truncated = false;
    // An index cursor, not shift(): a viral thread can queue thousands of
    // nodes and the array must not be re-indexed for every one of them.
    for (let cursor = 0; cursor < pending.length; cursor += 1) {
      if (replies.length >= THREAD_NODE_LIMIT || cursor >= THREAD_VISIT_LIMIT) {
        truncated = true;
        break;
      }
      const node = asRecord(pending[cursor]);
      // blocked and not-found replies carry no post: they are not readable,
      // so they are skipped rather than counted
      const post = mapPost(node?.post);
      if (post) {
        // a repeated node would inflate the counts and repeat its subtree
        if (seen.has(post.uri)) continue;
        seen.add(post.uri);
        replies.push(post);
      }
      if (Array.isArray(node?.replies)) pending.push(...node.replies);
    }
    return { ok: true, value: { replies, truncated } };
  } catch (error) {
    if (signal.aborted) throw error;
    return { ok: false, reason: networkFailureReason() };
  }
};

export const fetchThreadReplies = (
  uri: string,
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<ApiResult<BlueskyThreadPage>> =>
  sharedRequest(
    fetchImpl,
    `thread|${uri}`,
    (requestSignal) => requestThreadReplies(uri, fetchImpl, requestSignal),
    signal,
  );

const requestResolveHandle = async (
  handle: string,
  fetchImpl: typeof fetch,
  signal?: AbortSignal,
): Promise<ApiResult<string>> => {
  const normalizedHandle = handle.toLowerCase();
  try {
    const response = await fetchImpl(
      `${BSKY_API}/com.atproto.identity.resolveHandle?handle=${encodeURIComponent(normalizedHandle)}`,
      { signal: requestSignal(signal) },
    );
    if (!response.ok) return resolveHandleFailure(response);
    const body = asRecord(await response.json());
    const did = asString(body?.did);

    return did && isDidAccount(did) ? { ok: true, value: did } : { ok: false, reason: "notFound" };
  } catch (error) {
    if (signal?.aborted) throw error;
    return { ok: false, reason: networkFailureReason() };
  }
};

export const resolveHandle = (
  handle: string,
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<ApiResult<string>> => {
  if (!isHandleAccount(handle)) return Promise.resolve({ ok: false, reason: "badRequest" });
  return sharedRequest(
    fetchImpl,
    `handle|${handle.toLowerCase()}`,
    (requestSignal) => requestResolveHandle(handle, fetchImpl, requestSignal),
    signal,
  );
};

export const AUTHOR_FEED_LIMIT = 100;

const authorFeedFailure = (response: Response): ApiFailure => {
  if (response.status === 403 || response.status === 429) {
    return { ok: false, reason: "rateLimited" };
  }
  if (response.status === 400) return { ok: false, reason: "notFound" };
  return httpFailure(response);
};

const requestAuthorFeed = async (
  actor: string,
  cursor: string | null,
  fetchImpl: typeof fetch,
  signal: AbortSignal,
): Promise<ApiResult<BlueskyAuthorFeedPage>> => {
  if (!isDidAccount(actor)) return { ok: false, reason: "badRequest" };
  const key = `author|${actor}`;
  const limited = rateLimitFailure(key);
  if (limited) return limited;
  try {
    const params = new URLSearchParams({
      actor,
      filter: "posts_with_replies",
      includePins: "false",
      limit: String(AUTHOR_FEED_LIMIT),
    });
    if (cursor !== null) params.set("cursor", cursor);
    const response = await fetchImpl(
      `${BSKY_API}/app.bsky.feed.getAuthorFeed?${params.toString()}`,
      { signal: requestSignal(signal) },
    );
    if (!response.ok) {
      const result = authorFeedFailure(response);
      if (result.reason === "rateLimited") return { ...result, retryAt: rememberRateLimit(key) };
      return result;
    }
    const body = asRecord(await response.json());
    if (!Array.isArray(body?.feed)) return { ok: false, reason: "error" };
    const posts: BlueskyPost[] = [];
    for (const item of body.feed) {
      const entry = asRecord(item);
      if (entry?.reason) continue;
      const post = mapPost(entry?.post);
      const parsed = post ? parseAtUri(post.uri) : null;
      if (post && post.author.did === actor && parsed?.authority === actor) posts.push(post);
    }
    const nextCursor = asString(body.cursor);
    return { ok: true, value: { posts, cursor: nextCursor ?? null } };
  } catch (error) {
    if (signal.aborted) throw error;
    return { ok: false, reason: networkFailureReason() };
  }
};

export const fetchAuthorFeed = (
  actor: string,
  cursor: string | null = null,
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<ApiResult<BlueskyAuthorFeedPage>> =>
  sharedRequest(
    fetchImpl,
    JSON.stringify([actor, cursor]),
    (requestSignal) => requestAuthorFeed(actor, cursor, fetchImpl, requestSignal),
    signal,
  );

export const searchTaggedPosts = async (
  query: string,
  sort: SearchSort,
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<ApiResult<BlueskyPost[]>> => {
  const key = `search|${sort}|${query}`;
  const limited = rateLimitFailure(key);
  if (limited) return limited;
  try {
    const response = await fetchImpl(
      `${BSKY_API}/app.bsky.feed.searchPosts?q=${encodeURIComponent(query)}&limit=${SEARCH_LIMIT}&sort=${sort}`,
      { signal: requestSignal(signal) },
    );
    if (!response.ok) {
      const result = searchFailure(response);
      if (result.reason === "rateLimited") return { ...result, retryAt: rememberRateLimit(key) };
      return result;
    }
    const body = asRecord(await response.json());
    const raw = Array.isArray(body?.posts) ? body.posts : [];
    return {
      ok: true,
      value: raw.map((view) => mapPost(view)).filter((post): post is BlueskyPost => post !== null),
    };
  } catch (error) {
    if (signal?.aborted) throw error;
    return { ok: false, reason: networkFailureReason() };
  }
};

export const searchQueries = async (
  queries: readonly string[],
  sort: SearchSort,
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<ApiResult<BlueskyPost[]>> => {
  const lists: BlueskyPost[][] = [];
  const failures: ApiFailure[] = [];
  for (const query of queries) {
    const result = await searchTaggedPosts(query, sort, fetchImpl, signal);
    if (result.ok) lists.push(result.value);
    else failures.push(result);
  }
  const rateLimited = failures.some((failure) => failure.reason === "rateLimited");
  const retryAt = Math.max(
    0,
    ...failures
      .filter((failure) => failure.reason === "rateLimited" && failure.retryAt !== undefined)
      .map((failure) => failure.retryAt!),
  );
  if (lists.length === 0) {
    const reason = rateLimited
      ? "rateLimited"
      : failures.some((failure) => failure.reason === "badRequest")
        ? "badRequest"
        : "error";
    return retryAt > 0 ? { ok: false, reason, retryAt } : { ok: false, reason };
  }

  const seen = new Set<string>();
  const merged: BlueskyPost[] = [];
  const longest = Math.max(...lists.map((list) => list.length));
  for (let index = 0; index < longest && merged.length < SEARCH_LIMIT; index++) {
    for (const list of lists) {
      const post = list[index];
      if (!post || seen.has(post.uri)) continue;
      seen.add(post.uri);
      merged.push(post);
      if (merged.length >= SEARCH_LIMIT) break;
    }
  }
  return {
    ok: true,
    value: merged,
    ...(failures.length > 0
      ? {
          partial: {
            failed: failures.length,
            rateLimited,
            ...(retryAt > 0 ? { retryAt } : {}),
          } satisfies SearchPartial,
        }
      : {}),
  };
};
