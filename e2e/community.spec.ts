import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { DID, post, stubEmbed, stubGetPosts, stubResolveHandle } from "./bluesky-stubs";
import { expectNoHorizontalOverflow } from "./helpers";

test("the archive lists the verified seed rows with computed statuses", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-13T12:00:00-03:00"));
  await page.goto("/community");

  await expect(page).toHaveTitle("Community challenges · Palindromaker");
  await expect(page.getByRole("heading", { name: "Community challenges" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Discover", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByRole("link", { name: "Community archive" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByText("Challenge #293")).toBeVisible();
  await expect(page.getByRole("link", { name: "Challenge #293", exact: true })).toHaveAttribute(
    "href",
    "/community?community=293",
  );
  await expect(page.getByText("Open", { exact: true })).toBeVisible();
  await expect(page.getByText("#desafiopalindromo293")).toBeVisible();
  await expect(page.getByText("#desafiopalindromo36")).toHaveCount(0);
  await expect(page.getByText("Challenge #36")).toBeVisible();
  await expect(page.getByText("Closed", { exact: true }).first()).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Announcement on Bluesky — Challenge #293" }),
  ).toHaveAttribute("href", "https://bsky.app/profile/liamg11t.bsky.social/post/3n4b2pxrbu224");
});

test("?community selects one challenge and unknown numbers are handled", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-13T12:00:00-03:00"));
  await page.goto("/community?community=293");

  await expect(page.getByRole("heading", { name: "Challenge #293" })).toBeVisible();
  await expect(page.getByText("Curator: @liamg11t.bsky.social")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Challenge #36" })).toHaveCount(0);

  await page.getByRole("link", { name: "Back to all challenges" }).click();
  await expect(page).toHaveURL(/\/community$/);
  await expect(page.getByRole("heading", { name: "Challenge #36" })).toBeVisible();

  await page.goto("/community?community=999");
  await expect(page.getByRole("alert")).toContainText("isn’t in the archive");
  await expect(page.getByRole("link", { name: "Back to all challenges" })).toBeVisible();

  await page.goto("/community?community=abc");
  await expect(page.getByRole("alert")).toContainText("isn’t in the archive");
});

test("status and staleness update at their boundaries without a reload", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-13T23:58:00-03:00") });
  await page.goto("/community");

  await expect(page.getByText("Open", { exact: true })).toBeVisible();
  await expect(page.getByText("#desafiopalindromo293")).toBeVisible();
  await expect(page.getByText(/expected date has passed/)).toHaveCount(0);

  await page.clock.fastForward(2 * 60_000);

  const card293 = page
    .getByRole("article")
    .filter({ has: page.getByRole("heading", { name: "Challenge #293" }) });
  await expect(card293.getByText("Closed", { exact: true })).toBeVisible();
  await expect(card293.getByText("Practice only", { exact: true })).toBeVisible();
  await expect(page.getByText("Closed challenges are practice only")).toBeVisible();
  await expect(page.getByText("#desafiopalindromo293")).toHaveCount(0);

  await page.clock.fastForward(7 * 24 * 60 * 60_000 + 60_000);

  await expect(page.getByRole("status")).toContainText("The expected date has passed.");
  await expect(page.getByRole("link", { name: "See Liga Ágil on Bluesky" })).toHaveAttribute(
    "href",
    "https://bsky.app/profile/ligaagil.bsky.social",
  );
});

test("the detail view loads the official Bluesky embed only on click", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-13T12:00:00-03:00"));
  await stubResolveHandle(page);
  await stubGetPosts(page, [
    {
      ...post,
      uri: `at://${DID}/app.bsky.feed.post/3n4b2pxrbu224`,
      author: { ...post.author, handle: "liamg11t.bsky.social" },
    },
  ]);
  await stubEmbed(page);
  const blueskyRequests: string[] = [];
  page.on("request", (request) => {
    const host = new URL(request.url()).hostname;
    if (host === "api.bsky.app" || host === "embed.bsky.app") {
      blueskyRequests.push(request.url());
    }
  });

  await page.goto("/community?community=293");
  const showButton = page.getByRole("button", { name: "Show Bluesky post" });
  await expect(showButton).toBeVisible();
  await expect(showButton).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("iframe")).toHaveCount(0);
  expect(blueskyRequests).toEqual([]);

  await showButton.click();

  await expect(page.locator("iframe")).toHaveAttribute("src", /embed\.bsky\.app\/embed\//);
  await expect(page.locator("iframe")).toHaveAttribute("title", "Bluesky post");
  await expect(page.getByRole("button", { name: "Hide Bluesky post" })).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await expect(
    page.getByRole("link", { name: "Announcement on Bluesky — Challenge #293" }),
  ).toBeVisible();
  expect(blueskyRequests.length).toBeGreaterThan(0);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test("the community page passes the accessibility audit", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-13T12:00:00-03:00"));
  await page.goto("/community");
  await expect(page.getByRole("heading", { name: "Community challenges" })).toBeVisible();

  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test("the community page and detail view fit a phone without horizontal overflow", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-13T12:00:00-03:00"));
  await page.setViewportSize({ width: 390, height: 720 });
  await page.goto("/community");
  await expect(page.getByRole("heading", { name: "Community challenges" })).toBeVisible();
  await expectNoHorizontalOverflow(page);

  await page.goto("/community?community=293");
  await expect(page.getByRole("heading", { name: "Challenge #293" })).toBeVisible();
  await expectNoHorizontalOverflow(page);
});
