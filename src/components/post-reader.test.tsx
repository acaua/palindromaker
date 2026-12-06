import { cleanup, fireEvent, screen } from "@testing-library/react";
import { createRootRoute, createRoute, Outlet } from "@tanstack/react-router";
import { useState } from "react";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";

import PostReader from "@/components/post-reader";
import { useBlueskyPost } from "@/hooks/use-bluesky-post";
import type { PostRef } from "@/lib/bluesky-post";
import { validateExploreSearch } from "@/lib/explore-search";
import { BSKY_DID, makePost } from "@/test/bluesky-post";
import { renderWithRouter } from "@/test/render-with-router";

vi.mock("@/hooks/use-bluesky-post", () => ({ useBlueskyPost: vi.fn() }));
// the real embed mounts an iframe, which happy-dom would try to load
vi.mock("@/components/bluesky-embed", () => ({ default: () => <div data-testid="embed" /> }));

const mockedUseBlueskyPost = vi.mocked(useBlueskyPost);

const ref: PostRef = { kind: "uri", uri: `at://${BSKY_DID}/app.bsky.feed.post/1` };
const otherRef: PostRef = { kind: "uri", uri: `at://${BSKY_DID}/app.bsky.feed.post/2` };

const retry = () => {};

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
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
    expect(screen.getByRole("link", { name: "Edit this" })).not.toBeNull();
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
