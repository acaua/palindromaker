import { fireEvent, screen } from "@testing-library/react";
import { createRootRoute, createRoute } from "@tanstack/react-router";
import { beforeEach, describe, expect, test, vi } from "vite-plus/test";

import ThreadPalindromes from "@/components/thread-palindromes";
import { useBlueskyThread } from "@/hooks/use-bluesky-thread";
import type { BlueskyThreadState } from "@/hooks/use-bluesky-thread";
import { postHash } from "@/lib/bluesky-post";
import { prefersReducedData } from "@/lib/network-info";
import { makePost } from "@/test/bluesky-post";
import { renderWithRouter } from "@/test/render-with-router";

vi.mock("@/hooks/use-bluesky-thread", () => ({ useBlueskyThread: vi.fn() }));
vi.mock("@/lib/network-info", () => ({ prefersReducedData: vi.fn(() => false) }));

const mockedUseBlueskyThread = vi.mocked(useBlueskyThread);
const mockedReduced = vi.mocked(prefersReducedData);
const retry = vi.fn();

const reply = (rkey: string, overrides: Parameters<typeof makePost>[0] = {}) =>
  makePost({
    uri: `at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.post/${rkey}`,
    ...overrides,
  });

const ready = (replies: ReturnType<typeof makePost>[], truncated = false): BlueskyThreadState => ({
  status: "ready",
  page: { replies, truncated },
  failure: null,
  retry,
});

const state = (overrides: Partial<BlueskyThreadState>): BlueskyThreadState => ({
  status: "idle",
  page: null,
  failure: null,
  retry,
  ...overrides,
});

async function renderThread(post = makePost({ replyCount: 3 })) {
  const rootRoute = createRootRoute({
    component: () => (
      <>
        <span>mounted</span>
        <ThreadPalindromes post={post} />
      </>
    ),
  });
  const pRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/p",
    component: () => null,
  });
  const view = renderWithRouter({
    routeTree: rootRoute.addChildren([pRoute]),
    initialEntry: "/",
  });
  await screen.findByText("mounted");
  return view;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockedReduced.mockReturnValue(false);
});

describe("ThreadPalindromes", () => {
  test("lists the palindromes longest first, with the count and a link to each reply", async () => {
    const long = reply("a", { text: "A man, a plan, a canal: Panama" });
    mockedUseBlueskyThread.mockReturnValue(ready([reply("b", { text: "Level" }), long]));
    await renderThread();

    const section = await screen.findByRole("region", {
      name: "Longest palindromes in the replies",
    });
    expect(section.textContent).toContain("2 palindromes in the replies");
    // the count is announced when the section appears, like the empty states
    expect(screen.getByText("2 palindromes in the replies").getAttribute("role")).toBe("status");

    const read = screen.getAllByRole("link", { name: /Read this post/ });
    expect(read).toHaveLength(2);
    expect(read[0]?.getAttribute("href")).toBe(`/p#${postHash(long.uri)}`);
    // the longest palindrome leads the section
    const text = section.textContent ?? "";
    expect(text.indexOf("A man, a plan, a canal: Panama")).toBeGreaterThan(-1);
    expect(text.indexOf("A man, a plan, a canal: Panama")).toBeLessThan(text.indexOf("Level"));
  });

  test("names each row link after the palindrome it opens", async () => {
    // one author, two different palindromes: the handle alone would make the
    // two links indistinguishable to a screen reader
    mockedUseBlueskyThread.mockReturnValue(
      ready([reply("a", { text: "Level" }), reply("b", { text: "Noon" })]),
    );
    await renderThread();

    await screen.findByRole("region", { name: "Longest palindromes in the replies" });
    expect(
      screen.getByRole("link", { name: "Read this post — “Level” (@a.bsky.social)" }),
    ).not.toBeNull();
    expect(
      screen.getByRole("link", { name: "Read this post — “Noon” (@a.bsky.social)" }),
    ).not.toBeNull();
  });

  test("collapses duplicates, keeps the best-engaged copy and counts the rest", async () => {
    const best = reply("b", { text: "Level!", likeCount: 9 });
    mockedUseBlueskyThread.mockReturnValue(
      ready([reply("a", { text: "Level", likeCount: 1 }), best, reply("c", { text: "Level" })]),
    );
    await renderThread();

    const section = await screen.findByRole("region", {
      name: "Longest palindromes in the replies",
    });
    expect(section.textContent).toContain("1 palindrome in the replies");
    expect(section.textContent).toContain("also posted 2 more times");
    expect(screen.getByRole("link", { name: /Read this post/ }).getAttribute("href")).toBe(
      `/p#${postHash(best.uri)}`,
    );
  });

  test("counts the replies moderation withheld and never shows their text", async () => {
    mockedUseBlueskyThread.mockReturnValue(
      ready([reply("a", { text: "Level" }), reply("b", { text: "Noon", labels: ["porn"] })]),
    );
    await renderThread();

    const section = await screen.findByRole("region", {
      name: "Longest palindromes in the replies",
    });
    expect(section.textContent).toContain("1 palindrome in the replies");
    expect(section.textContent).toContain("1 reply hidden by moderation");
    expect(section.textContent).not.toContain("Noon");
  });

  test("says when every reply is hidden and still reports a truncated read", async () => {
    mockedUseBlueskyThread.mockReturnValue(
      ready([reply("a", { text: "Level", labels: ["porn"] })], true),
    );
    await renderThread();

    expect(await screen.findByText("Every reply is hidden by moderation.")).not.toBeNull();
    expect(screen.getByText("Some replies weren’t checked.")).not.toBeNull();
  });

  test("renders nothing when the replies hold no palindrome", async () => {
    mockedUseBlueskyThread.mockReturnValue(ready([reply("a", { text: "spoon" })]));
    const { container } = await renderThread();

    await screen.findByText("mounted");
    expect(container.querySelector("section")).toBeNull();
    expect(screen.queryByRole("region")).toBeNull();
  });

  test("shows the count and hides the rest behind Show all", async () => {
    const texts = ["Wow", "Noon", "Level", "Kayak", "Radar", "Civic", "Refer"];
    mockedUseBlueskyThread.mockReturnValue(
      ready(texts.map((text, index) => reply(`r${index}`, { text }))),
    );
    await renderThread();

    const section = await screen.findByRole("region", {
      name: "Longest palindromes in the replies",
    });
    expect(section.textContent).toContain("Showing 5 of 7");
    expect(screen.getAllByRole("listitem")).toHaveLength(5);

    fireEvent.click(screen.getByRole("button", { name: "Show all 7" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(7);
    expect(section.textContent).toContain("7 palindromes in the replies");

    fireEvent.click(screen.getByRole("button", { name: "Show fewer" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
  });

  test("a vanished post says the replies are gone, with no retry", async () => {
    mockedUseBlueskyThread.mockReturnValue(
      state({ status: "failed", failure: { reason: "notFound" } }),
    );
    await renderThread();

    expect(await screen.findByText("These replies aren’t available.")).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  test("an offline failure reads as offline and can be retried", async () => {
    mockedUseBlueskyThread.mockReturnValue(
      state({ status: "failed", failure: { reason: "offline" } }),
    );
    await renderThread();

    expect(await screen.findByText(/Reconnect to load the replies/)).not.toBeNull();
    expect(screen.getByRole("button", { name: "Try again" })).not.toBeNull();
  });

  test("a post with no replies renders nothing at all", async () => {
    mockedUseBlueskyThread.mockReturnValue(ready([]));
    const { container } = await renderThread(makePost({ replyCount: 0 }));

    expect(container.querySelector("section")).toBeNull();
    expect(mockedUseBlueskyThread).toHaveBeenCalledWith(expect.any(String), false);
  });

  test("under Save-Data nothing is fetched until the reader asks", async () => {
    mockedReduced.mockReturnValue(true);
    mockedUseBlueskyThread.mockReturnValue(ready([reply("a", { text: "Level" })]));
    await renderThread();

    const load = await screen.findByRole("button", { name: "Show replies" });
    expect(screen.queryByRole("listitem")).toBeNull();
    expect(mockedUseBlueskyThread).toHaveBeenLastCalledWith(expect.any(String), false);

    fireEvent.click(load);
    expect(screen.getByRole("listitem")).not.toBeNull();
    expect(mockedUseBlueskyThread).toHaveBeenLastCalledWith(expect.any(String), true);
  });

  test("a retry keeps the section and shows it is loading", async () => {
    let status: "failed" | "loading" = "failed";
    const retryMock = vi.fn(() => {
      status = "loading";
    });
    mockedUseBlueskyThread.mockImplementation(() =>
      status === "loading"
        ? { status: "loading", page: null, failure: null, retry: retryMock }
        : {
            status: "failed",
            page: null,
            failure: { reason: "error" },
            retry: retryMock,
          },
    );
    await renderThread();

    expect(await screen.findByText("Couldn’t load the replies.")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(retryMock).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Loading replies…")).not.toBeNull();
    expect(
      screen.getByRole("region", { name: "Longest palindromes in the replies" }),
    ).not.toBeNull();
    expect(screen.queryByText("Couldn’t load the replies.")).toBeNull();
  });

  test("a throttle reads as a throttle", async () => {
    mockedUseBlueskyThread.mockReturnValue(
      state({
        status: "failed",
        failure: { reason: "rateLimited", cooldownSeconds: 60, retryAt: Date.now() + 60_000 },
      }),
    );
    await renderThread();

    expect(await screen.findByText(/Bluesky asked for a pause/)).not.toBeNull();
    expect(screen.getByRole("button", { name: /Try again in/ })).not.toBeNull();
  });

  test("shows the hidden count even when no visible reply holds a palindrome", async () => {
    mockedUseBlueskyThread.mockReturnValue(
      ready([reply("a", { text: "spoon" }), reply("b", { text: "Noon", labels: ["porn"] })]),
    );
    await renderThread();

    const section = await screen.findByRole("region", {
      name: "Longest palindromes in the replies",
    });
    expect(section.textContent).toContain("1 reply hidden by moderation");
    expect(section.textContent).toContain("No palindromes in the replies.");
  });
});
