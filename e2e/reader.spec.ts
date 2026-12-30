import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { URI, post, replyPost, stubBluesky } from "./bluesky-stubs";
import {
  LONG_TEXT,
  arc,
  expectNoHorizontalOverflow,
  expectOutlinesToFit,
  reader,
  scrollToEnd,
  shareUrl,
} from "./helpers";
import { SAMPLE_CONTENT } from "@/lib/sample";

// clipboard access has to be granted for the exact-copy test to observe what
// the app writes
test.use({ permissions: ["clipboard-read", "clipboard-write"] });

// the mobile project is scoped to this spec (playwright.config.ts)
const isMobile = () => test.info().project.name === "mobile";

const open = async (page: Page, text: string) => {
  await page.goto(shareUrl(text));
  await reader(page).waitFor();
};

test("the reader is static text: no editable surface and no editor chrome", async ({ page }) => {
  await open(page, SAMPLE_CONTENT);

  await expect(reader(page)).toContainText(SAMPLE_CONTENT);
  await expect(page.locator("[contenteditable]")).toHaveCount(0);
  // the editor's controls stay home
  await expect(page.getByRole("button", { name: "Share" })).toHaveCount(0);
  await expect(page.getByText("Find words")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "A shared palindrome" })).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("Palindrome");
});

test("the center and the clash stay marked without backgrounds", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await open(page, "abba");
  await expect(reader(page).locator(".letter-center-first")).toHaveCSS("outline-style", "solid");

  await open(page, "abca");
  await expect(reader(page).locator(".letter-clash").first()).toHaveCSS("outline-style", "solid");
});

test("the stepper walks the pairs from the ends to the center", async ({ page }) => {
  await open(page, "abba");
  const next = page.getByRole("button", { name: "Next pair" });
  const prev = page.getByRole("button", { name: "Previous pair" });

  // it opens on pair 1, so the first step goes to the next one
  await expect(page.getByText("Pair 1 of 2")).toBeVisible();
  await expect(reader(page).locator(".letter-pivot")).toHaveCount(1);
  await expect(prev).toBeDisabled();

  await next.click();
  // the innermost even pair is the centre and the end is a boundary
  await expect(page.getByText("Center pair")).toBeVisible();
  await expect(next).toBeDisabled();

  await prev.click();
  await expect(page.getByText("Pair 1 of 2")).toBeVisible();
});

test("the stepper works while text is selected; the swipe does not", async ({ page }) => {
  test.skip(isMobile(), "keyboard/mouse selection is a desktop gesture");
  await open(page, SAMPLE_CONTENT);

  // select the whole line: the buttons must still step, the swipe must not
  await page.evaluate(() => {
    const range = document.createRange();
    range.selectNodeContents(document.querySelector('[role="region"] p')!);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
  });

  await page.getByRole("button", { name: "Next pair" }).click();
  await expect(page.getByText("Pair 2 of")).toBeVisible();
});

test("tapping a letter lights its mirror pair", async ({ page }) => {
  await open(page, "abba");
  // the last letter: the reader opens with the first one chosen
  const letter = reader(page).locator('[data-step="0"]').last();
  await expect(letter).toHaveClass(/letter-mirror/);

  if (isMobile()) await letter.tap();
  else await letter.click();

  await expect(letter).toHaveClass(/letter-pivot/);
  await expect(reader(page).locator(".letter-pivot")).toHaveCount(1);
  await expect(reader(page).locator(".letter-mirror")).toHaveCount(1);
});

test("native drag-selection still works and does not trigger a pivot", async ({ page }) => {
  test.skip(isMobile(), "mouse drag is a desktop gesture");
  await open(page, SAMPLE_CONTENT);

  // from a pair in the middle, so a selection stealing the pivot would show
  await reader(page).locator('[data-step="3"]').first().click();
  const picked = reader(page).locator('[data-step="3"].letter-pivot');
  await expect(picked).toHaveCount(1);

  const box = (await reader(page).locator("p").first().boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + 2, y);
  await page.mouse.down();
  await page.mouse.move(box.x + 160, y, { steps: 8 });
  await page.mouse.up();

  const selected = await page.evaluate(() => window.getSelection()?.toString() ?? "");
  expect(selected.length).toBeGreaterThan(0);
  // the pair the user picked is still the active one
  await expect(picked).toHaveCount(1);
});

test("copy puts the exact raw text, line breaks included", async ({ page }) => {
  await open(page, `${SAMPLE_CONTENT}\n${SAMPLE_CONTENT}`);

  await page.getByRole("button", { name: "Copy text" }).click();

  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe(`${SAMPLE_CONTENT}\n${SAMPLE_CONTENT}`);
});

test("a phone has no horizontal overflow", async ({ page }) => {
  test.skip(!isMobile(), "viewport check is for the mobile project");
  await open(page, `${SAMPLE_CONTENT}\n${SAMPLE_CONTENT}`);

  await expectNoHorizontalOverflow(page);

  // a long unbreakable token has to wrap instead of widening the page
  // (the surface's `break-words`; the sample text is all short words)
  await open(page, "a".repeat(120));

  await expectNoHorizontalOverflow(page);
});

test("primary actions are at least 44px on a phone", async ({ page }) => {
  test.skip(!isMobile(), "touch target check is for the mobile project");
  await open(page, SAMPLE_CONTENT);

  for (const name of ["Copy text", "Previous pair", "Next pair"]) {
    const box = await page.getByRole("button", { name, exact: true }).boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
  for (const name of ["Edit this", "Make your own"]) {
    const box = await page.getByRole("link", { name, exact: true }).boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
});

test("the post reader's actions are at least 44px on a phone", async ({ page }) => {
  test.skip(!isMobile(), "touch target check is for the mobile project");
  await stubBluesky(page);
  await page.goto(`/p#b=${encodeURIComponent(URI)}`);

  await expect(reader(page)).toContainText("A man, a plan, a canal: Panama");
  for (const name of ["Copy text", "Copy link"]) {
    const box = await page.getByRole("button", { name, exact: true }).boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
  const view = await page.getByRole("link", { name: "View on Bluesky" }).boundingBox();
  expect(view?.height ?? 0).toBeGreaterThanOrEqual(44);
});

test("the post reader's reply palindromes fit and stay tappable on a phone", async ({ page }) => {
  test.skip(!isMobile(), "layout check is for the mobile project");
  await stubBluesky(page, {
    root: { ...post, replyCount: 2 },
    replies: [replyPost("reply-long", "A man, a plan, a canal: Panama")],
  });
  await page.goto(`/p#b=${encodeURIComponent(URI)}`);
  await expect(reader(page)).toContainText("A man, a plan, a canal: Panama");

  const section = page.getByRole("region", { name: "Longest palindromes in the replies" });
  await scrollToEnd(page);
  await expect(section).toContainText("1 palindrome in the replies");
  await expectNoHorizontalOverflow(page);

  const read = await section.getByRole("link", { name: /Read this post/ }).boundingBox();
  expect(read?.height ?? 0).toBeGreaterThanOrEqual(44);
});

// dispatch a horizontal swipe on the reader surface: a right-to-left drag
// steps forward. Used by the swipe test and the selection-guard test.
const swipe = (page: Page) =>
  page.evaluate(() => {
    const surface = document.querySelector('[role="region"]')!;
    const at = (x: number) =>
      new Touch({ identifier: 1, target: surface, clientX: x, clientY: 60 });
    const dispatch = (type: string, touches: Touch[], changed: Touch[]) =>
      surface.dispatchEvent(
        new TouchEvent(type, {
          touches,
          targetTouches: touches,
          changedTouches: changed,
          bubbles: true,
          cancelable: true,
        }),
      );
    dispatch("touchstart", [at(220)], [at(220)]);
    dispatch("touchend", [], [at(140)]);
  });

test("a swipe steps the mirror pair", async ({ page }) => {
  test.skip(!isMobile(), "touch swipe is for the mobile project");
  await open(page, "abba");

  await swipe(page);

  await expect(reader(page).locator('[data-step="1"].letter-pivot')).toHaveCount(1);
});

test("a swipe is ignored while text is selected", async ({ page }) => {
  test.skip(!isMobile(), "touch selection is for the mobile project");
  await open(page, SAMPLE_CONTENT);

  // select the whole line, then swipe: the selection must survive untouched
  await page.evaluate(() => {
    const range = document.createRange();
    range.selectNodeContents(document.querySelector('[role="region"] p')!);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
  });
  await swipe(page);

  await expect(reader(page).locator('[data-step="0"].letter-pivot')).toHaveCount(1);
});

test("the mobile reader passes the accessibility audit", async ({ page }) => {
  test.skip(!isMobile(), "one mobile audit");
  await open(page, SAMPLE_CONTENT);

  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});

test("a shared link opens with the first word joined to its mirror", async ({ page }) => {
  for (const text of ["never odd or even", LONG_TEXT, Array(11).fill(LONG_TEXT).join("\n")]) {
    await page.goto("about:blank");
    await open(page, text);
    await expect(arc(page)).toHaveCount(1);

    await expectOutlinesToFit(page, text.length > 40);

    // it does not move the page; reader.test.tsx covers the focus
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  }
});

test("a broken text and a lone letter have no arc", async ({ page }) => {
  for (const text of ["never odd or eleven", "a"]) {
    await page.goto("about:blank");
    await open(page, text);
    await expect(page.getByRole("status")).toBeVisible();
    await expect(page.locator("[data-mirror-arc]")).toHaveCount(0);
  }
});

test("the arc follows the chosen letter, and a lone center has none", async ({ page }) => {
  await open(page, "Was it a car or a cat I saw?");
  await expect(arc(page)).toHaveCount(1);
  const opening = (await arc(page).getAttribute("d"))!;

  // "it", which "t I" mirrors
  await reader(page).locator('[data-step="3"]').first().click();
  await expect(arc(page)).not.toHaveAttribute("d", opening);

  const next = page.getByRole("button", { name: "Next pair" });
  while (await next.isEnabled()) await next.click();
  await expect(page.getByText("Center", { exact: true })).toBeVisible();
  await expect(arc(page)).toHaveCount(0);
});

test("the arc follows the wrapping, takes no tap and hides in forced colors", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await open(page, SAMPLE_CONTENT);
  await expect(arc(page)).toHaveCount(1);
  const wide = (await arc(page).getAttribute("d"))!;
  await page.setViewportSize({ width: 320, height: 800 });
  await expect(arc(page)).not.toHaveAttribute("d", wide);

  const drawing = page.locator("[data-mirror-arc]");
  await expect(drawing).toHaveAttribute("aria-hidden", "true");
  await expect(drawing).toHaveCSS("pointer-events", "none");
  await page.emulateMedia({ forcedColors: "active" });
  await expect(drawing).toBeHidden();
});

test.describe("on a 320px phone", () => {
  test.use({ viewport: { width: 320, height: 568 } });

  for (const locale of ["pt-BR", "en", "es", "de", "fr", "it"]) {
    test.describe(locale, () => {
      test.use({ locale });

      test("the controls fit and keep their size", async ({ page }) => {
        test.skip(!isMobile(), "layout check is for the mobile project");
        await page.goto(shareUrl("never odd or even"));
        await expect(arc(page)).toHaveCount(1);
        await expect(page.locator("html")).toHaveAttribute("lang", locale);
        await expectNoHorizontalOverflow(page);

        const controls = await page.locator("main footer :is(a, button)").all();
        expect(controls).toHaveLength(5);
        for (const control of controls) {
          const box = (await control.boundingBox())!;
          expect(box.height).toBeGreaterThanOrEqual(44);
          expect(box.x).toBeGreaterThanOrEqual(0);
          expect(box.x + box.width).toBeLessThanOrEqual(320);
        }
      });
    });
  }
});
