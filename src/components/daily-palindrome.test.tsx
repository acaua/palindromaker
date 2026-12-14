import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";

import DailyPalindrome from "@/components/daily-palindrome";
import { useDailyPalindrome } from "@/hooks/use-daily-palindrome";
import type { BlueskySearchState } from "@/hooks/use-bluesky-search";
import { postHash } from "@/lib/bluesky-post";
import { makeItem } from "@/test/bluesky-post";
import { renderAtExplore } from "@/test/render-with-router";

vi.mock("@/hooks/use-daily-palindrome", () => ({ useDailyPalindrome: vi.fn() }));

const mockedUseDailyPalindrome = vi.mocked(useDailyPalindrome);

const state = (overrides: Partial<BlueskySearchState> = {}): BlueskySearchState => ({
  status: "ready",
  items: [],
  partial: null,
  restricted: 0,
  allRestricted: false,
  failure: null,
  retry: () => {},
  ...overrides,
});

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
});

describe("DailyPalindrome", () => {
  test("renders the picked palindrome and a link to its post", async () => {
    const item = makeItem();
    mockedUseDailyPalindrome.mockReturnValue(item);

    renderAtExplore(<DailyPalindrome state={state({ items: [item] })} />);

    expect(await screen.findByRole("heading", { name: "Palindrome of the day" })).not.toBeNull();
    expect(screen.getByText("A man, a plan, a canal: Panama")).not.toBeNull();
    const link = screen.getByRole("link", { name: "Open post" });
    expect(link.getAttribute("href")).toBe(`/p#${postHash(item.post.uri)}`);
  });

  test("renders nothing while the search is pending", () => {
    mockedUseDailyPalindrome.mockReturnValue(makeItem());

    render(<DailyPalindrome state={state({ status: "loading" })} />);

    expect(screen.queryByRole("heading")).toBeNull();
  });

  test("renders nothing when the search failed", () => {
    mockedUseDailyPalindrome.mockReturnValue(makeItem());

    render(<DailyPalindrome state={state({ status: "failed" })} />);

    expect(screen.queryByRole("heading")).toBeNull();
  });

  test("renders nothing without a pick", () => {
    mockedUseDailyPalindrome.mockReturnValue(null);

    render(<DailyPalindrome state={state({ items: [] })} />);

    expect(screen.queryByRole("heading")).toBeNull();
  });
});
