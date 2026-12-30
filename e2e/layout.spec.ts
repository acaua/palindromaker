import { expect, test, type Page } from "@playwright/test";

import {
  editor,
  expectNoHorizontalOverflow,
  keepVersion,
  mirrorSwitch,
  typeText,
  writeFreely,
} from "./helpers";

// The editor card is the rounded wrapper around the ProseMirror surface.
const editorCard = (page: Page) =>
  page.locator('div.rounded-sheet:has(div[contenteditable="true"])');
const panel = (page: Page) => page.locator("#word-finder-panel");
const finderTrigger = (page: Page) => page.getByRole("button", { name: "Find words" });

// At xl the finder sits beside the sheet, open until the writer closes it.
test.describe("docked finder", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("sits beside the sheet, aligned with the editor shell", async ({ page }) => {
    await page.goto("/");
    await expect(panel(page)).toBeVisible();
    await expectNoHorizontalOverflow(page);

    const card = await editorCard(page).boundingBox();
    const brand = await page.locator("header nav a").first().boundingBox();
    const menu = await page.getByRole("button", { name: "Menu" }).boundingBox();
    const panelBox = await panel(page).boundingBox();
    expect(card).not.toBeNull();
    expect(brand).not.toBeNull();
    expect(menu).not.toBeNull();
    expect(panelBox).not.toBeNull();
    expect(card!.width).toBeGreaterThanOrEqual(760);
    expect(Math.abs(brand!.x - card!.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(menu!.x + menu!.width - (panelBox!.x + panelBox!.width))).toBeLessThanOrEqual(
      1,
    );
    expect(await panel(page).evaluate((element) => getComputedStyle(element).position)).toBe(
      "fixed",
    );
    // the sidebar fills the rail height, not just a compact card
    expect(panelBox!.height).toBeGreaterThan(700);

    expect(Math.abs(panelBox!.y - card!.y)).toBeLessThanOrEqual(1);

    // it covers nothing, so Escape leaves it alone
    await expect(finderTrigger(page)).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(panel(page)).toBeVisible();
  });

  test("closes to give the text the whole width, and is remembered apart from the phone's", async ({
    page,
  }) => {
    await page.goto("/");
    const before = await editorCard(page).boundingBox();
    await page.getByRole("button", { name: "Close word finder" }).click();

    await expect(panel(page)).toHaveCount(0);
    await expect(finderTrigger(page)).toBeFocused();
    const after = await editorCard(page).boundingBox();
    expect(after!.width).toBeGreaterThan(before!.width + 300);
    expect(after!.y).toBe(before!.y);

    await page.reload();
    await expect(finderTrigger(page)).toBeVisible();
    await expect(panel(page)).toHaveCount(0);

    // below the editor the finder still starts closed, whatever the rail does
    await finderTrigger(page).click();
    await expect(panel(page)).toBeVisible();
    await page.setViewportSize({ width: 1024, height: 900 });
    await expect(panel(page)).toHaveCount(0);
    // widening the window shows the rail again without taking the focus
    await editor(page).focus();
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(panel(page)).toBeVisible();
    await expect(editor(page)).toBeFocused();
  });
});

// Writing must never move the line being written.
for (const viewport of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test(`nothing moves the text while writing at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("/");
    await editor(page).click();
    const spots = async () => {
      const text = await editor(page).locator("p").first().boundingBox();
      const card = await editorCard(page).boundingBox();
      const more = await page.getByRole("button", { name: "More", exact: true }).boundingBox();
      return [text!.y, card!.y, card!.height, more!.y].map(Math.round);
    };
    const blank = await spots();

    // the first letter: tagline, example and hint go, the title field comes
    await typeText(page, "ab");
    await expect(page.getByLabel("Document title")).toBeVisible();
    await expect(page.getByText("Each letter you type")).toHaveCount(0);
    expect(await spots()).toEqual(blank);

    // breaking it: mirroring pauses and the restore offer appears
    await page.waitForTimeout(100);
    await typeText(page, "a");
    await keepVersion(page);
    await writeFreely(page);
    await editor(page).focus();
    await page.keyboard.press("End");
    await typeText(page, "x");
    await expect(page.getByRole("button", { name: "Restore", exact: true })).toBeVisible();
    await mirrorSwitch(page).click();
    await expect(editor(page)).toBeFocused();
    await expect(page.getByText("Mirroring waits")).toBeVisible();
    expect(await spots()).toEqual(blank);
  });
}

test("composing the first letters on a blank page keeps them and moves nothing", async ({
  page,
}) => {
  await page.goto("/");
  await editor(page).click();
  const top = async () => (await editor(page).locator("p").first().boundingBox())!.y;
  const before = await top();
  const input = await page.context().newCDPSession(page);
  for (const text of ["n", "ni", "nin"]) {
    await input.send("Input.imeSetComposition", {
      text,
      selectionStart: text.length,
      selectionEnd: text.length,
    });
    await expect(editor(page)).toHaveText(text);
  }
  await expect(page.locator("[data-blank-page]")).toHaveCount(0);
  await input.send("Input.insertText", { text: "ñin" });
  await expect(editor(page)).toHaveText("ñin");
  expect(await top()).toBe(before);
});

test.describe("reduced motion", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });

  test("finishing a palindrome moves nothing", async ({ page }) => {
    await page.goto("/");
    await writeFreely(page);
    await editor(page).click();
    await typeText(page, "abba");
    const share = page.locator(".share-lit");
    await expect(share).toBeVisible();
    await expect(share).toHaveCSS("animation-name", "none");
  });
});

test.describe("document-not-found shell", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("shares the editor shell's left edge", async ({ page }) => {
    await page.goto("/d/does-not-exist");
    const heading = page.getByRole("heading", { name: "Document not found" });
    await expect(heading).toBeVisible();

    const brand = await page.locator("header nav a").first().boundingBox();
    const h1 = await heading.boundingBox();
    expect(brand).not.toBeNull();
    expect(h1).not.toBeNull();
    expect(Math.abs(brand!.x - h1!.x)).toBeLessThanOrEqual(1);
    await expectNoHorizontalOverflow(page);
  });
});

test.describe("header at the md breakpoint", () => {
  test.use({ viewport: { width: 768, height: 900 } });

  test("fits every UI language without wrapping a link", async ({ page }) => {
    await page.goto("/saved");

    for (const lang of ["pt", "en", "es", "de", "fr", "it"]) {
      await page.evaluate((uiLang) => {
        localStorage.setItem("palindromaker:prefs:v1", JSON.stringify({ uiLang }));
      }, lang);
      await page.reload();
      // the first nav is the desktop row; the second is the mobile panel
      await expect(page.locator("header nav").first()).toBeVisible();

      const layout = await page.evaluate(() => {
        const nav = document.querySelectorAll("header nav")[0];
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          wrapped: [...(nav?.querySelectorAll(":scope > div a") ?? [])]
            .map((link) => Math.round(link.getBoundingClientRect().height))
            // one line of text in its pill is 36px; two would be 56
            .filter((height) => height > 40).length,
        };
      });
      expect(layout.overflow, lang).toBeLessThanOrEqual(1);
      expect(layout.wrapped, lang).toBe(0);
    }
  });
});

test.describe("in-flow finder", () => {
  test.use({ viewport: { width: 834, height: 1112 } });

  test("keeps the tablet editor wide and puts the panel below the card", async ({ page }) => {
    await page.goto("/");
    const card = await editorCard(page).boundingBox();
    expect(card).not.toBeNull();
    expect(card!.width).toBeGreaterThanOrEqual(700);
    await expect(panel(page)).toHaveCount(0);
    await expect(finderTrigger(page)).toBeVisible();

    await finderTrigger(page).click();
    await expect(panel(page)).toBeVisible();
    expect(await panel(page).evaluate((element) => getComputedStyle(element).position)).not.toBe(
      "fixed",
    );

    // opening scrolls the panel into view; compare both boxes at the top
    await page.evaluate(() => window.scrollTo(0, 0));
    const cardAtTop = await editorCard(page).boundingBox();
    const panelBox = await panel(page).boundingBox();
    expect(cardAtTop).not.toBeNull();
    expect(panelBox).not.toBeNull();
    expect(panelBox!.y).toBeGreaterThanOrEqual(cardAtTop!.y + cardAtTop!.height - 1);
    await expectNoHorizontalOverflow(page);
  });
});
