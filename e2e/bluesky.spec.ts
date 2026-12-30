import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import {
  expectNoHorizontalOverflow,
  loadExample,
  reader,
  replaceAll,
  scrollToEnd,
} from "./helpers";
import {
  DID,
  RKEY,
  URI,
  post,
  replyPost,
  stubAuthorFeed,
  stubBluesky,
  stubEmbed,
  stubGetPosts,
  stubResolveHandle,
  stubSearch,
  taggedPost,
} from "./bluesky-stubs";

test("a #b= link embeds the post and shows only its palindrome", async ({ page }) => {
  await stubBluesky(page);
  await page.goto(`/p#b=${encodeURIComponent(URI)}`);

  await expect(
    page.locator(`iframe[src*="/embed/${DID}/app.bsky.feed.post/${RKEY}"]`),
  ).toBeVisible();
  await expect(reader(page)).toContainText("A man, a plan, a canal: Panama");
  await expect(reader(page)).not.toContainText("My favourite");

  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});

test("a post's palindrome opens in the editor, credited to its author", async ({ page }) => {
  await stubBluesky(page);
  await page.goto(`/p#b=${encodeURIComponent(URI)}`);
  await page.getByRole("link", { name: "Open in editor" }).click();

  await expect(page).toHaveURL(/\/d\/[^/?#]+$/);
  await expect(page.getByRole("textbox", { name: "Palindrome editor" })).toContainText(
    "A man, a plan, a canal: Panama",
  );
  await expect(page.locator(`[value="Based on @${post.author.handle}"]`)).toBeVisible();
});

test("Explore cards wrap long tokens instead of overflowing a phone", async ({ page }) => {
  const longPost = {
    ...post,
    record: {
      ...post.record,
      text: `${post.record.text} https://example.com/${"a".repeat(220)}`,
    },
  };
  await stubGetPosts(page, [longPost]);
  const other = { ...longPost, uri: `${URI}other` };
  await stubSearch(page, [longPost, other]);
  await stubResolveHandle(page);
  await stubEmbed(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/explore");

  await expect(page.getByRole("heading", { name: "Explore" })).toBeVisible();
  // the longest palindrome in it is the unbroken run in the link
  await expect(page.getByRole("link", { name: /^a{100}/ }).first()).toBeVisible();
  await expectNoHorizontalOverflow(page);

  const widestRightEdge = await page
    .locator("main section, main li")
    .evaluateAll((cards) => Math.max(...cards.map((card) => card.getBoundingClientRect().right)));
  expect(widestRightEdge).toBeLessThanOrEqual(390);
});

test("the empty card checks a pasted post link in place", async ({ page }) => {
  await stubBluesky(page);
  await page.goto("/p");

  await expect(page.getByRole("heading", { name: "Nothing shared here" })).toBeVisible();
  await page
    .getByRole("textbox", { name: /post/ })
    .fill(`https://bsky.app/profile/pal.bsky.social/post/${RKEY}`);
  await page.getByRole("button", { name: "Show palindrome" }).click();

  // same route, new hash: the reader must re-render, not sit on the empty card
  await expect(reader(page)).toContainText("A man, a plan, a canal: Panama");
  expect(page.url()).toContain("b=");
  // the resolved post moves focus to the reader's heading (announced by its
  // name), so a screen reader learns the page changed
  await expect(page.getByRole("heading", { name: "A shared palindrome" })).toBeFocused();
});

test("Explore result links use SPA navigation and leave modifier clicks native", async ({
  page,
}) => {
  await stubBluesky(page);
  await page.goto("/explore");

  await expect(page.getByRole("heading", { name: "Explore" })).toBeVisible();
  const palindromeLink = page.getByRole("link", {
    name: "A man, a plan, a canal: Panama!",
    exact: true,
  });
  await expect(palindromeLink).toBeVisible();
  await expect(palindromeLink).toHaveAttribute("href", `/p#b=${encodeURIComponent(URI)}`);

  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);

  const spaMarker = `explore-spa-${Date.now()}`;
  await page.evaluate((marker) => {
    document.documentElement.dataset.exploreSpaProbe = marker;
    const probe = { seen: false, appDefaultPrevented: true };
    (window as unknown as { __exploreLinkProbe: typeof probe }).__exploreLinkProbe = probe;
    window.addEventListener(
      "click",
      (event) => {
        probe.seen = true;
        probe.appDefaultPrevented = event.defaultPrevented;
        event.preventDefault();
      },
      { once: true },
    );
  }, spaMarker);

  await palindromeLink.click({ modifiers: ["ControlOrMeta"] });
  expect(
    await page.evaluate(
      () =>
        (
          window as unknown as {
            __exploreLinkProbe: { seen: boolean; appDefaultPrevented: boolean };
          }
        ).__exploreLinkProbe,
    ),
  ).toEqual({ seen: true, appDefaultPrevented: false });
  await expect(page).toHaveURL(/\/explore$/);

  await palindromeLink.click();
  await expect(reader(page)).toContainText("A man, a plan, a canal: Panama");
  await expect(page).toHaveURL(`/p#b=${encodeURIComponent(URI)}`);
  await expect(page.locator("html")).toHaveAttribute("data-explore-spa-probe", spaMarker);
});

test("an account view lists palindrome posts and loads older pages explicitly", async ({
  page,
}) => {
  const older = {
    ...post,
    uri: `${URI}older`,
    record: { ...post.record, text: "Level" },
  };
  const requestCount = await stubAuthorFeed(page, [post], [older]);
  await stubResolveHandle(page);
  await page.goto("/explore?account=pal.bsky.social");

  await expect(
    page.getByRole("heading", { name: /Palindromes by @pal\.bsky\.social/ }),
  ).toBeVisible();
  await expect(page.getByText("A man, a plan, a canal: Panama").first()).toBeVisible();
  expect(requestCount()).toBe(1);

  const loadOlder = page.getByRole("button", { name: "Load older posts" });
  await expect(loadOlder).toBeVisible();
  await loadOlder.click();
  await expect(page.getByText("Level").first()).toBeVisible();
  expect(requestCount()).toBe(2);

  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});

test("Explore reports a throttle and offers a retry", async ({ page }) => {
  await stubEmbed(page);
  await page.route("**/xrpc/app.bsky.feed.searchPosts*", (route) =>
    route.fulfill({ status: 403, body: "" }),
  );
  await page.goto("/explore");

  await expect(page.getByText(/Bluesky asked for a pause/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
});

test("Explore reports a rejected search distinctly", async ({ page }) => {
  await stubEmbed(page);
  await page.route("**/xrpc/app.bsky.feed.searchPosts*", (route) =>
    route.fulfill({ status: 400, body: "" }),
  );
  await page.goto("/explore");

  await expect(page.getByText(/couldn’t process this search/i)).toBeVisible();
});

test("Explore reports an empty page", async ({ page }) => {
  await stubEmbed(page);
  await stubSearch(page, []);
  await page.goto("/explore");

  await expect(page.getByText("No posts found right now.")).toBeVisible();
});

test("Explore says when moderation hid every result", async ({ page }) => {
  await stubEmbed(page);
  const hidden = {
    ...post,
    uri: `${URI}-hidden`,
    cid: "cid-hidden",
    author: { ...post.author, labels: [{ val: "!hide" }] },
  };
  await page.route("**/xrpc/app.bsky.feed.searchPosts*", (route) =>
    route.fulfill({ json: { posts: [hidden] } }),
  );
  await page.goto("/explore");

  await expect(page.getByText("All loaded results were hidden by moderation.")).toBeVisible();
  await expect(page.getByRole("listitem")).toHaveCount(0);
  await expect(page.getByText("No posts found right now.")).toHaveCount(0);

  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});

test("Explore counts moderation-hidden results beside the visible list", async ({ page }) => {
  await stubEmbed(page);
  const hidden = {
    ...post,
    uri: `${URI}-hidden`,
    cid: "cid-hidden",
    author: { ...post.author, labels: [{ val: "!hide" }] },
  };
  await page.route("**/xrpc/app.bsky.feed.searchPosts*", (route) =>
    route.fulfill({ json: { posts: [post, hidden] } }),
  );
  await page.goto("/explore");

  // the one result left is the pick of the day
  await expect(page.getByRole("region", { name: "Palindrome of the day" })).toBeVisible();
  await expect(page.getByText("1 post hidden by moderation")).toBeVisible();
});

test("Explore without palindromes offers the other sort", async ({ page }) => {
  await stubEmbed(page);
  const plain = taggedPost("plain", "spoon", "palindrome");
  await page.route("**/xrpc/app.bsky.feed.searchPosts*", (route) => {
    const sort = new URL(route.request().url()).searchParams.get("sort");
    return route.fulfill({ json: { posts: sort === "latest" ? [post] : [plain] } });
  });
  await page.goto("/explore");

  await expect(page.getByText("No posts with a palindrome among the ones loaded.")).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole("button", { name: "See recent posts" }).click();

  await expect(page.getByRole("button", { name: "Recent", exact: true })).toBeFocused();
  await expect(
    page.getByRole("listitem").getByRole("link", { name: "A man, a plan, a canal: Panama" }),
  ).toBeVisible();
});

test("Explore keeps a partial pt-BR search visible", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("palindromaker:prefs:v1", JSON.stringify({ uiLang: "pt" }));
  });
  const text = "A grama é amarga #palindromo";
  const tagStart = text.indexOf("#palindromo");
  const ptPost = {
    ...post,
    uri: `${URI}-pt`,
    cid: "cid-pt",
    record: {
      ...post.record,
      text,
      facets: [
        {
          index: {
            byteStart: Buffer.byteLength(text.slice(0, tagStart)),
            byteEnd: Buffer.byteLength(text),
          },
          features: [{ $type: "app.bsky.richtext.facet#tag", tag: "palindromo" }],
        },
      ],
    },
  };
  await page.route("**/xrpc/app.bsky.feed.searchPosts*", (route) => {
    const query = new URL(route.request().url()).searchParams.get("q");
    return query === "#palíndromo"
      ? route.fulfill({ status: 403, body: "" })
      : route.fulfill({ json: { posts: [ptPost] } });
  });
  await page.goto("/explore");

  await expect(page.getByRole("heading", { name: "Explorar" })).toBeVisible();
  await expect(page.getByText(/Algumas buscas foram pausadas pelo Bluesky/)).toBeVisible();
  await expect(page.getByRole("region", { name: "Palíndromo do dia" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Tentar novamente em \d+ segundos/ }),
  ).toBeDisabled();
});

test("the post reader lists the thread's longest palindromes", async ({ page }) => {
  const long = replyPost("reply-long", "A man, a plan, a canal: Panama");
  const short = replyPost("reply-short", "Level", { likeCount: 4 });
  const adult = replyPost("reply-adult", "Noon", { labels: [{ val: "porn" }] });
  await stubBluesky(page, {
    root: { ...post, replyCount: 3 },
    replies: [short, long, adult],
  });
  await page.goto(`/p#b=${encodeURIComponent(URI)}`);

  await expect(reader(page)).toContainText("A man, a plan, a canal: Panama");

  // the replies are a second, deferred request: scrolling is what asks for it
  const section = page.getByRole("region", { name: "Longest palindromes in the replies" });
  await scrollToEnd(page);
  await expect(section).toContainText("2 palindromes in the replies");
  await expect(section).toContainText("1 reply hidden by moderation");
  await expect(section).not.toContainText("Noon");

  const rows = section.getByRole("listitem");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("A man, a plan, a canal: Panama");
  await expect(section.getByRole("link", { name: /Read this post/ }).first()).toHaveAttribute(
    "href",
    `/p#b=${encodeURIComponent(long.uri)}`,
  );

  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});

test("a thread row opens that reply's reader", async ({ page }) => {
  const level = replyPost("reply-level", "Level");
  await stubBluesky(page, {
    root: { ...post, replyCount: 2 },
    replies: [level],
  });
  await page.goto(`/p#b=${encodeURIComponent(URI)}`);
  await expect(reader(page)).toContainText("A man, a plan, a canal: Panama");

  const section = page.getByRole("region", { name: "Longest palindromes in the replies" });
  await scrollToEnd(page);
  await expect(section).toBeVisible();
  await section.getByRole("link", { name: /Read this post/ }).click();

  await expect(page).toHaveURL(`/p#b=${encodeURIComponent(level.uri)}`);
  await expect(reader(page)).toContainText("Level");
  await expect(
    page.locator(`iframe[src*="/embed/${DID}/app.bsky.feed.post/reply-level"]`),
  ).toBeVisible();
  // an in-app arrival moves focus to the resolved heading
  await expect(page.getByRole("heading", { name: "A shared palindrome" })).toBeFocused();
});

test("a post with no palindrome keeps the embed and says so", async ({ page }) => {
  await stubEmbed(page);
  await stubGetPosts(page, [{ ...post, record: { ...post.record, text: "spoon" } }]);
  await page.goto(`/p#b=${encodeURIComponent(URI)}`);

  await expect(page.getByText("No palindrome found in this post.")).toBeVisible();
  await expect(page.locator(`iframe[src*="/embed/${DID}/"]`)).toBeVisible();
});

test("a restricted post is not extracted", async ({ page }) => {
  await stubEmbed(page);
  await stubGetPosts(page, [{ ...post, labels: [{ val: "porn" }] }]);
  await page.goto(`/p#b=${encodeURIComponent(URI)}`);

  await expect(page.getByText(/logged-out viewers/)).toBeVisible();
  await expect(page.locator('[role="region"]')).toHaveCount(0);
});

test("the editor posts the palindrome to Bluesky", async ({ page }) => {
  await page.addInitScript(() => {
    const opened: string[] = [];
    (window as unknown as { __opened: string[] }).__opened = opened;
    window.open = ((url?: string | URL) => {
      opened.push(url instanceof URL ? url.href : String(url ?? ""));
      return null;
    }) as typeof window.open;
  });
  await page.goto("/");
  await loadExample(page);

  const trigger = page.getByRole("button", { name: "Share" });
  await expect(trigger).toBeEnabled();
  await expect(trigger).toHaveAttribute("title", /Share this palindrome/);
  await trigger.click();

  const post = page.getByRole("button", { name: "Post to Bluesky" });
  await expect(post).toHaveAttribute("title", /Open Bluesky/);
  await post.click();

  const opened = await page.evaluate(() => (window as unknown as { __opened: string[] }).__opened);
  expect(opened).toHaveLength(1);
  expect(opened[0]).toContain("https://bsky.app/intent/compose?text=");
  expect(decodeURIComponent(opened[0])).toContain("/p#t=");

  // no longer a palindrome: the trigger disables with the shared reason
  await replaceAll(page, "hello world");
  await expect(trigger).toBeDisabled();
  await expect(trigger).toHaveAttribute("title", /isn’t a palindrome yet/);
});
