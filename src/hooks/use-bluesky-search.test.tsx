import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vite-plus/test";

import { useBlueskySearch } from "@/hooks/use-bluesky-search";
import { searchQueries } from "@/lib/bluesky-api";
import { BSKY_DID, makePost } from "@/test/bluesky-post";
import { createTestQueryClient, queryWrapper } from "@/test/query-client";

vi.mock("@/lib/bluesky-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/bluesky-api")>();
  return { ...actual, searchQueries: vi.fn() };
});

const mockedSearch = vi.mocked(searchQueries);
let client: ReturnType<typeof createTestQueryClient>;

beforeEach(() => {
  client = createTestQueryClient();
  vi.clearAllMocks();
});

describe("useBlueskySearch", () => {
  test("keeps only posts actually tagged, drops restricted ones", async () => {
    const tagged = makePost({ uri: `at://${BSKY_DID}/app.bsky.feed.post/1`, tags: ["palindromo"] });
    const mentioned = makePost({ uri: `at://${BSKY_DID}/app.bsky.feed.post/2`, tags: [] });
    mockedSearch.mockResolvedValue({
      ok: true,
      value: [tagged, mentioned],
    });

    const { result } = renderHook(() => useBlueskySearch("pt", "top"), {
      wrapper: queryWrapper(client),
    });

    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.items.map(({ post }) => post)).toEqual([tagged]);
    // one query per tag, no OR (Bluesky search has no boolean operator)
    expect(mockedSearch.mock.calls[0]?.slice(0, 2)).toEqual([
      ["#palíndromo", "#palindromo"],
      "top",
    ]);
  });

  test("a partial answer is ready, keeps its items and reports the missing tags", async () => {
    const tagged = makePost({ uri: `at://${BSKY_DID}/app.bsky.feed.post/1`, tags: ["palindromo"] });
    mockedSearch.mockResolvedValue({
      ok: true,
      value: [tagged],
      partial: { failed: 1, rateLimited: true, retryAt: Date.now() + 60_000 },
    });

    const { result } = renderHook(() => useBlueskySearch("pt", "top"), {
      wrapper: queryWrapper(client),
    });

    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.items.map(({ post }) => post)).toEqual([tagged]);
    expect(result.current.partial).toMatchObject({ failed: 1, rateLimited: true });
  });

  test("reports moderation-withheld results instead of just an empty list", async () => {
    const hidden = makePost({
      uri: `at://${BSKY_DID}/app.bsky.feed.post/hidden`,
      tags: ["palindromo"],
      labels: ["porn"],
    });
    mockedSearch.mockResolvedValue({ ok: true, value: [hidden] });

    const { result } = renderHook(() => useBlueskySearch("pt", "top"), {
      wrapper: queryWrapper(client),
    });

    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.items).toEqual([]);
    expect(result.current.restricted).toBe(1);
    expect(result.current.allRestricted).toBe(true);
  });

  test("a throttle and a malformed query get their own failure", async () => {
    mockedSearch.mockResolvedValue({ ok: false, reason: "rateLimited" });
    const limited = renderHook(() => useBlueskySearch("en", "latest"), {
      wrapper: queryWrapper(client),
    });
    await waitFor(() =>
      expect(limited.result.current.failure).toMatchObject({
        reason: "rateLimited",
        cooldownSeconds: 60,
      }),
    );
    if (limited.result.current.failure?.reason === "rateLimited") {
      expect(limited.result.current.failure.retryAt).toBeTypeOf("number");
    }

    mockedSearch.mockResolvedValue({ ok: false, reason: "badRequest" });
    const bad = renderHook(() => useBlueskySearch("en", "top"), {
      wrapper: queryWrapper(client),
    });
    await waitFor(() => expect(bad.result.current.failure).toEqual({ reason: "badRequest" }));
  });

  test("a network failure is an error", async () => {
    mockedSearch.mockResolvedValue({ ok: false, reason: "error" });
    const { result } = renderHook(() => useBlueskySearch("en", "latest"), {
      wrapper: queryWrapper(client),
    });

    await waitFor(() => expect(result.current.failure).toEqual({ reason: "error" }));
  });

  test("retry re-runs the search", async () => {
    mockedSearch.mockResolvedValue({ ok: false, reason: "rateLimited" });
    const { result } = renderHook(() => useBlueskySearch("en", "top"), {
      wrapper: queryWrapper(client),
    });
    await waitFor(() => expect(result.current.status).toBe("failed"));

    result.current.retry();
    await waitFor(() => expect(mockedSearch).toHaveBeenCalledTimes(2));
  });
});
