import { cleanup, screen, within } from "@testing-library/react";
import { createRootRoute, createRoute, Outlet } from "@tanstack/react-router";
import { afterEach, describe, expect, test } from "vite-plus/test";

import { CommunityView } from "@/components/community-page";
import { COMMUNITY_PACK } from "@/lib/community/challenges";
import { validateCommunitySearch } from "@/lib/community/search";
import type { CommunityPack } from "@/lib/community/types";
import { renderWithRouter } from "@/test/render-with-router";

afterEach(cleanup);

const at = (iso: string): Date => new Date(iso);

const cardFor = (label: string): HTMLElement => {
  const heading = screen.getByRole("heading", { name: label });
  const article = heading.closest("article");
  if (!article) throw new Error(`no card for ${label}`);
  return article;
};

const renderView = async ({
  pack = COMMUNITY_PACK,
  now,
  requested,
}: {
  pack?: CommunityPack;
  now: Date;
  requested?: string;
}) => {
  const rootRoute = createRootRoute({ component: () => <Outlet /> });
  const communityRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/community",
    validateSearch: validateCommunitySearch,
    component: () => <CommunityView pack={pack} now={now} requested={requested} />,
  });
  // DiscoverTabs links back to the Bluesky section
  const exploreRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/explore",
    component: () => null,
  });
  const result = renderWithRouter({
    routeTree: rootRoute.addChildren([communityRoute, exploreRoute]),
    initialEntry: "/community",
  });
  await screen.findByRole("heading", { name: "Community challenges" });
  return result;
};

describe("CommunityView", () => {
  test("lists challenges newest first with their computed statuses", async () => {
    await renderView({ now: at("2026-12-13T12:00:00-03:00") });

    const headings = screen
      .getAllByRole("heading", { level: 2 })
      .map((heading) => heading.textContent);
    expect(headings[0]).toBe("Challenge #293");
    expect(headings.at(-1)).toBe("Challenge #36");

    const openCard = cardFor("Challenge #293");
    expect(within(openCard).getByText("Open")).not.toBeNull();
    expect(within(openCard).getByText("#desafiopalindromo293")).not.toBeNull();

    const closedCard = cardFor("Challenge #36");
    expect(within(closedCard).getByText("Closed")).not.toBeNull();
    expect(within(closedCard).queryByText("#desafiopalindromo36")).toBeNull();
    expect(within(closedCard).getByText("#palindromo")).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Show Bluesky post" })).toBeNull();
    expect(
      screen.getAllByRole("link", { name: /^Announcement on Bluesky — Challenge #\d+$/ }),
    ).toHaveLength(7);
  });

  test("states that closed challenges are practice only", async () => {
    await renderView({ now: at("2026-12-14T00:01:00-03:00") });

    const closed = cardFor("Challenge #293");
    expect(within(closed).getByText("Closed")).not.toBeNull();
    // the page-level note explains practice once; the card only says Closed
    expect(within(closed).queryByText("Practice only")).toBeNull();
    expect(within(closed).queryByText("#desafiopalindromo293")).toBeNull();
    expect(
      screen.getAllByText(
        "Closed challenges are still open for practice, but don’t post with their numbered tag.",
      ),
    ).toHaveLength(1);
  });

  test("shows the stale notice and Bluesky link only after nextExpected", async () => {
    const { unmount } = await renderView({ now: at("2026-12-20T23:59:59-03:00") });
    expect(screen.queryByText(/expected date has passed/)).toBeNull();
    expect(screen.getByText(/Next challenge expected: December 20, 2026/)).not.toBeNull();
    unmount();

    await renderView({ now: at("2026-12-21T00:00:00-03:00") });
    expect(screen.getByRole("status").textContent).toContain("The expected date has passed.");
    expect(screen.getByText(/Was expected: December 20, 2026/)).not.toBeNull();
    expect(screen.queryByText(/Next challenge expected/)).toBeNull();
    const link = screen.getByRole("link", { name: "See Liga Ágil on Bluesky" });
    expect(link.getAttribute("href")).toBe("https://bsky.app/profile/ligaagil.bsky.social");
  });

  test("shows selected challenge details and handles missing selections", async () => {
    const first = await renderView({
      now: at("2026-12-13T12:00:00-03:00"),
      requested: "293",
    });
    expect(screen.getByRole("heading", { name: "Challenge #293" })).not.toBeNull();
    expect(screen.queryByRole("heading", { name: "Challenge #36" })).toBeNull();
    expect(screen.getByRole("link", { name: "Back to all challenges" }).getAttribute("href")).toBe(
      "/community",
    );
    expect(screen.getByText("Curator: @liamg11t.bsky.social")).not.toBeNull();
    expect(
      screen.getByRole("link", { name: "Announcement on Bluesky — Challenge #293" }),
    ).not.toBeNull();
    expect(screen.getByRole("button", { name: "Show Bluesky post" })).not.toBeNull();
    expect(screen.queryByTitle("Bluesky post")).toBeNull();
    first.unmount();

    await renderView({
      now: at("2026-12-13T12:00:00-03:00"),
      requested: "999",
    });
    expect(screen.getByRole("alert").textContent).toContain("isn’t in the archive");
    expect(screen.queryByRole("heading", { level: 2 })).toBeNull();
    expect(screen.getByRole("link", { name: "Back to all challenges" })).not.toBeNull();
  });

  test("shows results links when a challenge has them", async () => {
    const withResults: CommunityPack = {
      ...COMMUNITY_PACK,
      challenges: COMMUNITY_PACK.challenges.map((challenge) =>
        challenge.number === 293
          ? { ...challenge, results: "https://bsky.app/profile/ligaagil.bsky.social/post/results" }
          : challenge,
      ),
    };
    await renderView({
      pack: withResults,
      now: at("2026-12-13T12:00:00-03:00"),
      requested: "293",
    });
    expect(
      screen
        .getByRole("link", { name: "Results on Bluesky — Challenge #293" })
        .getAttribute("href"),
    ).toBe("https://bsky.app/profile/ligaagil.bsky.social/post/results");
  });

  test("shows an empty state when the archive has no challenges", async () => {
    await renderView({
      pack: { ...COMMUNITY_PACK, challenges: [] },
      now: at("2026-12-13T12:00:00-03:00"),
    });

    expect(screen.getByRole("status").textContent).toBe("No challenges in the archive yet.");
    expect(screen.queryByRole("heading", { level: 2 })).toBeNull();
  });
});
