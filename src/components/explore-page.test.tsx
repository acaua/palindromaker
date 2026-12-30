import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";

import ExplorePage from "@/components/explore-page";
import { useBlueskyAuthorFeed } from "@/hooks/use-bluesky-author-feed";
import { useBlueskySearch } from "@/hooks/use-bluesky-search";
import { useCountdown } from "@/hooks/use-countdown";
import { useDailyPalindrome } from "@/hooks/use-daily-palindrome";
import { postHash } from "@/lib/bluesky-post";
import { BSKY_DID, makeItem } from "@/test/bluesky-post";
import { cardLink } from "@/test/card-link";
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

  test("keeps the open forms behind a disclosure", async () => {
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

    expect(await screen.findByRole("heading", { name: "Explore" })).not.toBeNull();
    const trigger = screen.getByRole("button", { name: "Open a post or account" });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("button", { name: "Explore account" })).toBeNull();

    fireEvent.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("button", { name: "Explore account" })).not.toBeNull();
    expect(screen.getByRole("button", { name: "Show palindrome" })).not.toBeNull();
  });

  test("lists only posts with a palindrome", async () => {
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

  test("explains results with no palindromes and offers the other sort", async () => {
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

    fireEvent.click(screen.getByRole("button", { name: "See recent posts" }));
    const recent = screen.getByRole("button", { name: "Recent" });
    expect(recent.getAttribute("aria-pressed")).toBe("true");
    expect(document.activeElement).toBe(recent);
    expect(mockedSearch).toHaveBeenLastCalledWith("en", "latest");
    expect(screen.getByRole("button", { name: "See top posts" })).not.toBeNull();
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

  test("the day's pick reads the top results, not the sorted list", async () => {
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
    await waitFor(() => expect(cardLink("Radar")).not.toBeNull());

    const daily = screen.getByRole("heading", { name: "Palindrome of the day" }).closest("section");
    expect(daily).not.toBeNull();
    expect(daily?.contains(cardLink("Level"))).toBe(true);
    expect(daily?.contains(cardLink("Radar"))).toBe(false);
  });

  test("the day's pick leads the page and is not listed again", async () => {
    mockedSearch.mockReturnValue({
      status: "ready",
      items: [post],
      partial: null,
      restricted: 0,
      allRestricted: false,
      failure: null,
      retry: () => {},
    });
    mockedDaily.mockReturnValue(post);
    renderExplorePage();

    const heading = await screen.findByRole("heading", { name: "Palindrome of the day" });
    const card = within(heading.closest("section")!);
    expect(card.getAllByRole("link")[0]?.getAttribute("href")).toBe(
      `/p#${postHash(post.post.uri)}`,
    );
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
    // the only palindrome is on the page, so nothing claims there is none
    expect(screen.queryByText(/No posts with a palindrome/)).toBeNull();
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
    await screen.findByRole("heading", { name: "Explore" });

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

    expect((await screen.findByRole("alert")).textContent).toBe("That account doesn’t look valid.");
    expect(mockedSearch).not.toHaveBeenCalled();
  });
});
