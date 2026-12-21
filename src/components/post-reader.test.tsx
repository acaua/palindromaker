import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { createRootRoute, createRoute, Outlet } from "@tanstack/react-router";
import { useState } from "react";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";

import PostReader from "@/components/post-reader";
import { useBlueskyPost } from "@/hooks/use-bluesky-post";
import { useBlueskyThread } from "@/hooks/use-bluesky-thread";
import type { PostRef } from "@/lib/bluesky-post";
import { validateExploreSearch } from "@/lib/explore-search";
import { BSKY_DID, makePost } from "@/test/bluesky-post";
import { renderWithRouter } from "@/test/render-with-router";

vi.mock("@/hooks/use-bluesky-post", () => ({ useBlueskyPost: vi.fn() }));
vi.mock("@/hooks/use-bluesky-thread", () => ({ useBlueskyThread: vi.fn() }));
// the real embed mounts an iframe, which happy-dom would try to load
vi.mock("@/components/bluesky-embed", () => ({ default: () => <div data-testid="embed" /> }));

const mockedUseBlueskyPost = vi.mocked(useBlueskyPost);
const mockedUseBlueskyThread = vi.mocked(useBlueskyThread);

const ref: PostRef = { kind: "uri", uri: `at://${BSKY_DID}/app.bsky.feed.post/1` };
const otherRef: PostRef = { kind: "uri", uri: `at://${BSKY_DID}/app.bsky.feed.post/2` };

const retry = () => {};

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  mockedUseBlueskyThread.mockReturnValue({
    status: "idle",
    page: null,
    failure: null,
    retry: () => {},
  });
});

// Reader renders a TanStack Link, so the unit needs a router context
async function renderRouted(ui: ReactElement) {
  const rootRoute = createRootRoute({ component: () => <Outlet /> });
  const pRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/p",
    component: () => ui,
  });
  const exploreRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/explore",
    component: () => null,
    validateSearch: validateExploreSearch,
  });
  const view = renderWithRouter({
    routeTree: rootRoute.addChildren([pRoute, exploreRoute]),
    initialEntry: "/p",
  });
  await Promise.resolve();
  return view;
}

// a controllable IntersectionObserver: the immediate stub in the DOM setup
// makes every target visible at once, which cannot show whether a later
// render started a new gate or inherited the old one
class ManualIntersectionObserver implements IntersectionObserver {
  static instances: ManualIntersectionObserver[] = [];
  readonly root: Element | Document | null = null;
  readonly rootMargin: string = "0px";
  readonly scrollMargin: string = "0px";
  readonly thresholds: ReadonlyArray<number> = [];
  private readonly callback: IntersectionObserverCallback;
  private target: Element | null = null;

  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback;
    ManualIntersectionObserver.instances.push(this);
  }

  observe(target: Element): void {
    this.target = target;
  }

  unobserve(): void {}

  disconnect(): void {}

  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }

  fire(): void {
    if (!this.target) return;
    this.callback(
      [{ isIntersecting: true, target: this.target } as unknown as IntersectionObserverEntry],
      this,
    );
  }
}

// the post that arrives mid-mount: one click re-renders PostReader the way
// the page's hash change delivers an arrival — a new input plus the
// announce flag, with the hook answering the resolved post by then
function ArrivingPost() {
  const [arrived, setArrived] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setArrived(true)}>
        arrive
      </button>
      <PostReader input={arrived ? otherRef : ref} announce={arrived} />
    </>
  );
}

describe("PostReader", () => {
  test("shows the embed and the extracted palindrome", async () => {
    mockedUseBlueskyPost.mockReturnValue({
      status: "ready",
      post: makePost(),
      failure: null,
      retry,
    });
    const { container } = await renderRouted(<PostReader input={ref} />);

    expect(await screen.findByText("Copy text")).not.toBeNull();
    expect(screen.getByTestId("embed")).not.toBeNull();
    expect(container.querySelector('[role="region"]')?.textContent).toContain(
      "A man, a plan, a canal: Panama",
    );
    // the reader footer carries all four share actions
    // a copy opened in the editor credits the author
    const open = screen.getByRole("link", { name: "Open in editor" });
    expect(open.getAttribute("href")).toMatch(/^\/\?by=a\.bsky\.social#t=A%20man/);
    expect(
      screen.getByRole("link", { name: "Make your own palindrome" }).getAttribute("href"),
    ).toBe("/");
    expect(screen.getByRole("button", { name: "Copy link" })).not.toBeNull();
    const moreBy = screen.getByRole("link", { name: "More by @a.bsky.social" });
    expect(moreBy.getAttribute("href")).toBe(`/explore?account=${encodeURIComponent(BSKY_DID)}`);
    expect(screen.getByRole("link", { name: "View on Bluesky" })).not.toBeNull();
  });

  test("keeps the embed but says so when there is no palindrome", async () => {
    mockedUseBlueskyPost.mockReturnValue({
      status: "ready",
      post: makePost({ text: "spoon" }),
      failure: null,
      retry,
    });
    const { container } = await renderRouted(<PostReader input={ref} />);

    expect(await screen.findByText("No palindrome found in this post.")).not.toBeNull();
    expect(screen.getByTestId("embed")).not.toBeNull();
    expect(container.querySelector('[role="region"]')).toBeNull();
    expect(screen.getByRole("link", { name: "More by @a.bsky.social" })).not.toBeNull();
  });

  test("a restricted post is not extracted", async () => {
    mockedUseBlueskyPost.mockReturnValue({
      status: "ready",
      post: makePost({ labels: ["porn"] }),
      failure: null,
      retry,
    });
    await renderRouted(<PostReader input={ref} />);

    expect(await screen.findByText(/logged-out viewers/)).not.toBeNull();
    expect(screen.queryByText("Copy text")).toBeNull();
    expect(screen.getByRole("link", { name: "More by @a.bsky.social" })).not.toBeNull();
  });

  test("a post with no palindrome still shows the palindromes in its replies", async () => {
    mockedUseBlueskyPost.mockReturnValue({
      status: "ready",
      post: makePost({ text: "spoon", replyCount: 2 }),
      failure: null,
      retry,
    });
    mockedUseBlueskyThread.mockReturnValue({
      status: "ready",
      page: { replies: [makePost({ text: "Level" })], truncated: false },
      failure: null,
      retry,
    });
    await renderRouted(<PostReader input={ref} />);

    expect(await screen.findByText("No palindrome found in this post.")).not.toBeNull();
    const section = await screen.findByRole("region", {
      name: "Longest palindromes in the replies",
    });
    expect(section.textContent).toContain("Level");
  });

  test("a restricted post withholds its replies too", async () => {
    mockedUseBlueskyPost.mockReturnValue({
      status: "ready",
      post: makePost({ labels: ["porn"], replyCount: 2 }),
      failure: null,
      retry,
    });
    await renderRouted(<PostReader input={ref} />);

    expect(await screen.findByText(/logged-out viewers/)).not.toBeNull();
    expect(screen.queryByRole("region", { name: "Longest palindromes in the replies" })).toBeNull();
  });

  test("loading, notFound and error each read their own message", async () => {
    mockedUseBlueskyPost.mockReturnValue({ status: "loading", post: null, failure: null, retry });
    await renderRouted(<PostReader input={ref} />);
    expect(await screen.findByText("Loading the post…")).not.toBeNull();
    cleanup();

    mockedUseBlueskyPost.mockReturnValue({
      status: "failed",
      post: null,
      failure: { reason: "notFound" },
      retry,
    });
    await renderRouted(<PostReader input={ref} />);
    expect(await screen.findByText("That post isn’t available.")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Try again" })).not.toBeNull();
    cleanup();

    mockedUseBlueskyPost.mockReturnValue({
      status: "failed",
      post: null,
      failure: { reason: "error" },
      retry,
    });
    await renderRouted(<PostReader input={ref} />);
    expect(await screen.findByText("Couldn’t load the post.")).not.toBeNull();
    cleanup();

    mockedUseBlueskyPost.mockReturnValue({
      status: "failed",
      post: null,
      failure: { reason: "badRequest" },
      retry,
    });
    await renderRouted(<PostReader input={ref} />);
    expect(await screen.findByText("Bluesky couldn’t load this post.")).not.toBeNull();
    cleanup();

    mockedUseBlueskyPost.mockReturnValue({
      status: "failed",
      post: null,
      failure: { reason: "offline" },
      retry,
    });
    await renderRouted(<PostReader input={ref} />);
    expect(await screen.findByText("You’re offline. Reconnect to load the post.")).not.toBeNull();
  });

  test("a cached post opens with its in-view gate reset", async () => {
    vi.stubGlobal("IntersectionObserver", ManualIntersectionObserver);
    ManualIntersectionObserver.instances = [];
    const first = makePost({ text: "Level", replyCount: 2 });
    const second = makePost({
      uri: `at://${BSKY_DID}/app.bsky.feed.post/2`,
      text: "Noon",
      replyCount: 2,
    });
    mockedUseBlueskyPost.mockImplementation((input) => ({
      status: "ready",
      post: input?.kind === "uri" && input.uri === second.uri ? second : first,
      failure: null,
      retry,
    }));
    mockedUseBlueskyThread.mockReturnValue({
      status: "ready",
      page: { replies: [makePost({ text: "Kayak" })], truncated: false },
      failure: null,
      retry,
    });

    await renderRouted(<ArrivingPost />);
    await screen.findByText("Copy text");
    // the first post's section has not been seen yet, so it has not asked
    expect(mockedUseBlueskyThread).toHaveBeenCalledWith(first.uri, false);

    act(() => ManualIntersectionObserver.instances.at(-1)?.fire());
    await waitFor(() => expect(mockedUseBlueskyThread).toHaveBeenLastCalledWith(first.uri, true));

    // a cached post renders without unmounting the reader; the new section
    // must start gated again instead of inheriting "in view"
    fireEvent.click(screen.getByRole("button", { name: "arrive" }));
    await waitFor(() => expect(mockedUseBlueskyThread).toHaveBeenLastCalledWith(second.uri, false));
  });

  test("a fresh mount with a ready post leaves the heading alone", async () => {
    mockedUseBlueskyPost.mockReturnValue({
      status: "ready",
      post: makePost(),
      failure: null,
      retry,
    });
    const { container } = await renderRouted(<PostReader input={ref} />);

    await screen.findByText("Copy text");
    // a reload or a warm-cache navigation mounts ready: no announcement
    expect(document.activeElement).not.toBe(container.querySelector("h1"));
  });

  test("a mount that already carries the arrival announces the resolved post", async () => {
    mockedUseBlueskyPost.mockReturnValue({
      status: "ready",
      post: makePost(),
      failure: null,
      retry,
    });
    const { container } = await renderRouted(<PostReader input={ref} announce />);

    await screen.findByText("Copy text");
    expect(document.activeElement).toBe(container.querySelector("h1"));
  });

  test("a post that arrives mid-mount is announced; the fresh mount was not", async () => {
    mockedUseBlueskyPost.mockReturnValue({
      status: "ready",
      post: makePost(),
      failure: null,
      retry,
    });
    const { container } = await renderRouted(<ArrivingPost />);

    // mounted fresh with the input already present: no announcement
    await screen.findByText("Copy text");
    expect(document.activeElement).not.toBe(container.querySelector("h1"));

    // the arrival: a new input and the announce flag, as the page's hash
    // change delivers them
    fireEvent.click(screen.getByRole("button", { name: "arrive" }));

    expect(document.activeElement).toBe(container.querySelector("h1"));
  });
});
