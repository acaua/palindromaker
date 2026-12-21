import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";

import ExplorePage from "@/components/explore-page";
import { useBlueskyAuthorFeed } from "@/hooks/use-bluesky-author-feed";
import { useBlueskySearch } from "@/hooks/use-bluesky-search";
import { useCountdown } from "@/hooks/use-countdown";
import { useDailyPalindrome } from "@/hooks/use-daily-palindrome";
import { BSKY_DID, makeItem } from "@/test/bluesky-post";
import { renderAtExplore } from "@/test/render-with-router";

vi.mock("@/hooks/use-bluesky-search", () => ({ useBlueskySearch: vi.fn() }));
vi.mock("@/hooks/use-bluesky-author-feed", () => ({ useBlueskyAuthorFeed: vi.fn() }));
vi.mock("@/hooks/use-countdown", () => ({ useCountdown: vi.fn() }));
vi.mock("@/hooks/use-daily-palindrome", () => ({ useDailyPalindrome: vi.fn(() => null) }));

const mockedSearch = vi.mocked(useBlueskySearch);
const mockedFeed = vi.mocked(useBlueskyAuthorFeed);
const mockedCountdown = vi.mocked(useCountdown);
const mockedDaily = vi.mocked(useDailyPalindrome);

const post = makeItem();

const feedState = (
  overrides: Partial<ReturnType<typeof useBlueskyAuthorFeed>> = {},
): ReturnType<typeof useBlueskyAuthorFeed> => ({
  status: "ready",
  items: [],
  hasMore: false,
  isLoadingMore: false,
  failure: null,
  nextPageFailure: null,
  allLoadedPostsRestricted: false,
  loadMore: () => {},
  retry: () => {},
  ...overrides,
});

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  mockedCountdown.mockReturnValue(60);
  mockedDaily.mockReturnValue(null);
});

const renderExplorePage = () => renderAtExplore(<ExplorePage />);

describe("ExplorePage", () => {
  test("lists the results", async () => {
    mockedSearch.mockReturnValue({
      status: "ready",
      items: [post],
      partial: null,
      restricted: 0,
      allRestricted: false,
      failure: null,
      retry: () => {},
    });
    renderExplorePage();

    expect(await screen.findByText("Palindromes on Bluesky")).not.toBeNull();
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });

  test("marks the current Discover section and keeps the open forms behind a disclosure", async () => {
    mockedSearch.mockReturnValue({
      status: "ready",
      items: [post],
      partial: null,
      restricted: 0,
      allRestricted: false,
      failure: null,
      retry: () => {},
    });
    renderExplorePage();

    expect(await screen.findByRole("heading", { name: "Palindromes on Bluesky" })).not.toBeNull();
    const tabs = screen.getByRole("navigation", { name: "Discover sections" });
    expect(
      within(tabs).getByRole("link", { name: "Bluesky posts" }).getAttribute("aria-current"),
    ).toBe("page");
    expect(within(tabs).getByRole("link", { name: "Community archive" }).getAttribute("href")).toBe(
      "/community",
    );

    const summary = screen.getByText("Open a post or account");
    const details = summary.closest("details");
    expect(details).not.toBeNull();
    expect(details?.hasAttribute("open")).toBe(false);
    // the forms exist but only appear after the disclosure opens
    expect(within(details!).getByPlaceholderText(/alice\.bsky\.social/)).not.toBeNull();
  });

  test("lists only posts with a palindrome by default", async () => {
    const plain = makeItem({
      uri: `at://${BSKY_DID}/app.bsky.feed.post/plain`,
      text: "spoon",
    });
    mockedSearch.mockReturnValue({
      status: "ready",
      items: [post, plain],
      partial: null,
      restricted: 0,
      allRestricted: false,
      failure: null,
      retry: () => {},
    });
    renderExplorePage();

    expect(await screen.findAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByText("Posts with a palindrome: 1 of 2")).not.toBeNull();
  });

  test("shows every tagged post when the filter is cleared", async () => {
    const plain = makeItem({
      uri: `at://${BSKY_DID}/app.bsky.feed.post/plain`,
      text: "spoon",
    });
    mockedSearch.mockReturnValue({
      status: "ready",
      items: [post, plain],
      partial: null,
      restricted: 0,
      allRestricted: false,
      failure: null,
      retry: () => {},
    });
    renderExplorePage();
    expect(await screen.findAllByRole("listitem")).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "All" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  test("renders results a page at a time and resets the page on a new sort", async () => {
    const posts = Array.from({ length: 26 }, (_, index) =>
      makeItem({ uri: `at://${BSKY_DID}/app.bsky.feed.post/page-${index}` }),
    );
    mockedSearch.mockReturnValue({
      status: "ready",
      items: posts,
      partial: null,
      restricted: 0,
      allRestricted: false,
      failure: null,
      retry: () => {},
    });
    renderExplorePage();

    expect(await screen.findAllByRole("listitem")).toHaveLength(24);
    const showMore = screen.getByRole("button", { name: "Show more posts" });
    showMore.focus();
    fireEvent.click(showMore);

    const cards = screen.getAllByRole("listitem");
    expect(cards).toHaveLength(26);
    expect(screen.queryByRole("button", { name: "Show more posts" })).toBeNull();
    // the button disappears with the last batch; focus lands on the first new post
    expect(document.activeElement?.closest("li")).toBe(cards[24]);

    fireEvent.click(screen.getByRole("button", { name: "Recent" }));

    expect(screen.getAllByRole("listitem")).toHaveLength(24);
    expect(screen.getByRole("button", { name: "Show more posts" })).not.toBeNull();
  });

  test("explains a page with no palindromes and offers to show all", async () => {
    const plain = makeItem({
      uri: `at://${BSKY_DID}/app.bsky.feed.post/plain`,
      text: "spoon",
    });
    mockedSearch.mockReturnValue({
      status: "ready",
      items: [plain],
      partial: null,
      restricted: 0,
      allRestricted: false,
      failure: null,
      retry: () => {},
    });
    renderExplorePage();

    expect(
      await screen.findByText("No posts with a palindrome among the ones loaded."),
    ).not.toBeNull();
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);

    const allButton = screen.getByRole("button", { name: "All" });
    fireEvent.click(screen.getByRole("button", { name: "Show all posts" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByText("Posts with a palindrome: 0 of 1")).not.toBeNull();
    expect(document.activeElement).toBe(allButton);
  });

  test("the filter resets on a fresh visit", async () => {
    const plain = makeItem({
      uri: `at://${BSKY_DID}/app.bsky.feed.post/plain`,
      text: "spoon",
    });
    mockedSearch.mockReturnValue({
      status: "ready",
      items: [post, plain],
      partial: null,
      restricted: 0,
      allRestricted: false,
      failure: null,
      retry: () => {},
    });
    const { unmount } = renderExplorePage();
    expect(await screen.findAllByRole("listitem")).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "All" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(2);

    unmount();
    renderExplorePage();
    expect(await screen.findAllByRole("listitem")).toHaveLength(1);
  });

  test("switching sort re-queries", async () => {
    mockedSearch.mockReturnValue({
      status: "ready",
      items: [],
      partial: null,
      restricted: 0,
      allRestricted: false,
      failure: null,
      retry: () => {},
    });
    renderExplorePage();
    await screen.findByText(/No posts found right now/);

    fireEvent.click(screen.getByRole("button", { name: "Recent" }));
    expect(mockedSearch).toHaveBeenCalledWith("en", "top");
    expect(mockedSearch).toHaveBeenLastCalledWith("en", "latest");
  });

  test("the daily card reads the top results, not the sorted list", async () => {
    const top = makeItem({
      uri: `at://${BSKY_DID}/app.bsky.feed.post/top`,
      text: "Level",
    });
    const latest = makeItem({
      uri: `at://${BSKY_DID}/app.bsky.feed.post/latest`,
      text: "Radar",
    });
    mockedSearch.mockImplementation((_lang, sort) => ({
      status: "ready",
      items: sort === "top" ? [top] : [latest],
      partial: null,
      restricted: 0,
      allRestricted: false,
      failure: null,
      retry: () => {},
    }));
    mockedDaily.mockImplementation((_lang, items) => items[0] ?? null);
    renderExplorePage();
    await screen.findByText("Palindromes on Bluesky");

    fireEvent.click(screen.getByRole("button", { name: "Recent" }));
    await screen.findByText("Radar");

    const daily = screen.getByRole("heading", { name: "Palindrome of the day" }).closest("section");
    expect(daily).not.toBeNull();
    expect(within(daily as HTMLElement).getByText("Level")).not.toBeNull();
    expect(within(daily as HTMLElement).queryByText("Radar")).toBeNull();
  });

  test("a partial answer stays visible and says the list is incomplete", async () => {
    const retry = vi.fn();
    mockedSearch.mockReturnValue({
      status: "ready",
      items: [post],
      failure: null,
      partial: { failed: 1, rateLimited: true, retryAt: Date.now() + 30_000 },
      restricted: 1,
      allRestricted: false,
      retry,
    });
    renderExplorePage();

    expect(await screen.findByText(/Some searches were paused by Bluesky/)).not.toBeNull();
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByText("1 post hidden by moderation")).not.toBeNull();
    const button = screen.getByRole("button", { name: /Try again in \d+ seconds/ });
    expect(button.getAttribute("disabled")).toBe("");
  });

  test("a partial non-throttle failure can be retried at once", async () => {
    const retry = vi.fn();
    mockedSearch.mockReturnValue({
      status: "ready",
      items: [post],
      failure: null,
      partial: { failed: 1, rateLimited: false },
      restricted: 0,
      allRestricted: false,
      retry,
    });
    renderExplorePage();

    expect(await screen.findByText(/Some results couldn’t be loaded/)).not.toBeNull();
    const button = screen.getByRole("button", { name: "Try again" });
    expect(button.getAttribute("disabled")).toBeNull();
    fireEvent.click(button);
    expect(retry).toHaveBeenCalledTimes(1);
  });

  test("says when every loaded result was hidden by moderation", async () => {
    mockedSearch.mockReturnValue({
      status: "ready",
      items: [],
      partial: null,
      restricted: 2,
      allRestricted: true,
      failure: null,
      retry: () => {},
    });
    renderExplorePage();

    expect(await screen.findByText("All loaded results were hidden by moderation.")).not.toBeNull();
    expect(screen.queryByText(/No posts found right now/)).toBeNull();
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
  });

  test("counts results hidden by moderation beside the visible list", async () => {
    mockedSearch.mockReturnValue({
      status: "ready",
      items: [post],
      partial: null,
      restricted: 2,
      allRestricted: false,
      failure: null,
      retry: () => {},
    });
    renderExplorePage();

    expect(await screen.findAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByText("2 posts hidden by moderation")).not.toBeNull();
  });

  test("a throttle gets its own message and a held retry", async () => {
    const retry = vi.fn();
    mockedSearch.mockReturnValue({
      status: "failed",
      items: [],
      partial: null,
      restricted: 0,
      allRestricted: false,
      failure: { reason: "rateLimited", cooldownSeconds: 60, retryAt: 1_000 },
      retry,
    });
    renderExplorePage();

    expect(await screen.findByText(/Bluesky asked for a pause/)).not.toBeNull();
    const button = screen.getByRole("button", { name: /Try again in \d+ seconds/ });
    expect(button.getAttribute("disabled")).toBe("");
  });

  test("the held retry releases at zero and fires", async () => {
    const retry = vi.fn();
    mockedSearch.mockReturnValue({
      status: "failed",
      items: [],
      partial: null,
      restricted: 0,
      allRestricted: false,
      failure: { reason: "rateLimited", cooldownSeconds: 60, retryAt: 1_000 },
      retry,
    });
    mockedCountdown.mockReturnValue(0);
    renderExplorePage();

    expect(await screen.findByText(/Bluesky asked for a pause/)).not.toBeNull();
    const button = screen.getByRole("button", { name: "Try again" });
    expect(button.getAttribute("disabled")).toBeNull();
    fireEvent.click(button);
    expect(retry).toHaveBeenCalledTimes(1);
  });

  test("other failures can be retried", async () => {
    const retry = vi.fn();
    mockedSearch.mockReturnValue({
      status: "failed",
      items: [],
      partial: null,
      restricted: 0,
      allRestricted: false,
      failure: { reason: "error" },
      retry,
    });
    renderExplorePage();

    const button = await screen.findByRole("button", { name: "Try again" });
    fireEvent.click(button);
    expect(retry).toHaveBeenCalledTimes(1);
  });

  test("a malformed search reads differently from a network failure", async () => {
    mockedSearch.mockReturnValue({
      status: "failed",
      items: [],
      partial: null,
      restricted: 0,
      allRestricted: false,
      failure: { reason: "badRequest" },
      retry: () => {},
    });
    renderExplorePage();
    expect(await screen.findByText(/couldn’t process this search/i)).not.toBeNull();
  });

  test("being offline reads differently from a server failure", async () => {
    mockedSearch.mockReturnValue({
      status: "failed",
      items: [],
      partial: null,
      restricted: 0,
      allRestricted: false,
      failure: { reason: "offline" },
      retry: () => {},
    });
    renderExplorePage();
    expect(await screen.findByText(/you’re offline/i)).not.toBeNull();
  });

  test("reserves the daily pick's slot while the search is loading", async () => {
    mockedSearch.mockReturnValue({
      status: "loading",
      items: [],
      partial: null,
      restricted: 0,
      allRestricted: false,
      failure: null,
      retry: () => {},
    });
    const { container } = renderExplorePage();
    await screen.findByRole("heading", { name: "Palindromes on Bluesky" });

    // the skeleton is decorative; the list's own skeleton carries the status
    const slot = container.querySelector('section[aria-hidden="true"]');
    expect(slot).not.toBeNull();
    expect(screen.queryByRole("heading", { name: "Palindrome of the day" })).toBeNull();
  });

  test("account mode skips hashtag search and shows the account feed", async () => {
    mockedFeed.mockReturnValue(feedState({ items: [post] }));
    renderAtExplore(<ExplorePage />, "/explore?account=alice.bsky.social");

    expect(
      await screen.findByRole("heading", { name: /Palindromes by @alice\.bsky\.social/ }),
    ).not.toBeNull();
    expect(mockedSearch).not.toHaveBeenCalled();
  });

  test("same-route account navigation resets the view", async () => {
    mockedSearch.mockReturnValue({
      status: "ready",
      items: [],
      partial: null,
      restricted: 0,
      allRestricted: false,
      failure: null,
      retry: () => {},
    });
    mockedFeed.mockReturnValue(feedState());
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    renderExplorePage();

    const input = await screen.findByPlaceholderText("alice.bsky.social or bsky.app/profile/…");

    fireEvent.change(input, { target: { value: "alice.bsky.social" } });
    fireEvent.submit(input.closest("form")!);
    expect(
      await screen.findByRole("heading", { name: /Palindromes by @alice\.bsky\.social/ }),
    ).not.toBeNull();
    expect(scrollTo).toHaveBeenCalledWith(0, 0);

    fireEvent.click(screen.getByRole("link", { name: "Back to Explore" }));
    expect(await screen.findByText("Palindromes on Bluesky")).not.toBeNull();
    scrollTo.mockRestore();
  });

  test("an empty account query shows the account validation state", async () => {
    mockedFeed.mockReturnValue(feedState());
    renderAtExplore(<ExplorePage />, "/explore?account=");

    expect((await screen.findByRole("alert")).textContent).toBe("That account doesn't look valid.");
    expect(mockedSearch).not.toHaveBeenCalled();
  });
});
