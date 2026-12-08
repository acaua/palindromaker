import { expect, test, type Page } from "@playwright/test";

import { expectNoHorizontalOverflow } from "./helpers";

// The editor card is the rounded wrapper around the ProseMirror surface.
const editorCard = (page: Page) => page.locator('div.rounded-xl:has(div[contenteditable="true"])');
const panel = (page: Page) => page.locator("#word-finder-panel");
const finderTrigger = (page: Page) => page.getByRole("button", { name: "Find words" });

// The editor page reserves the 25rem rail at xl: the closed state fills it
// with the FinderRail invitation, and opening the finder swaps it into the
// same box without moving the editor or the header.
test.describe("docked finder", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("swaps the closed rail into the finder without moving the editor", async ({ page }) => {
    await page.goto("/");
    await expect(panel(page)).toHaveCount(0);
    await expect(page.locator("#finder-rail")).toBeVisible();

    const before = await editorCard(page).boundingBox();
    const brandBefore = await page.locator("header nav a").first().boundingBox();
    const selectBefore = await page.locator("header nav select").first().boundingBox();
    const railBefore = await page.locator("#finder-rail").boundingBox();
    expect(before).not.toBeNull();
    expect(brandBefore).not.toBeNull();
    expect(selectBefore).not.toBeNull();
    expect(railBefore).not.toBeNull();
    expect(before!.width).toBeGreaterThanOrEqual(760);
    expect(Math.abs(brandBefore!.x - before!.x)).toBeLessThanOrEqual(1);
    expect(
      Math.abs(selectBefore!.x + selectBefore!.width - (railBefore!.x + railBefore!.width)),
    ).toBeLessThanOrEqual(1);

    await page.getByRole("button", { name: "Open word finder" }).click();
    await expect(panel(page)).toBeVisible();
    await expect(page.locator("#finder-rail")).toHaveCount(0);
    // a fine pointer lands in the search
    await expect(page.locator('input[aria-label="search words"]')).toBeFocused();
    expect(await panel(page).evaluate((element) => getComputedStyle(element).position)).toBe(
      "fixed",
    );

    const after = await editorCard(page).boundingBox();
    const selectAfter = await page.locator("header nav select").first().boundingBox();
    const panelBox = await panel(page).boundingBox();
    expect(after).not.toBeNull();
    expect(selectAfter).not.toBeNull();
    expect(panelBox).not.toBeNull();
    expect(Math.abs(after!.x - before!.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(after!.y - before!.y)).toBeLessThanOrEqual(1);
    expect(
      Math.abs(selectAfter!.x + selectAfter!.width - (panelBox!.x + panelBox!.width)),
    ).toBeLessThanOrEqual(1);

    await page.getByRole("button", { name: "Close word finder" }).click();
    await expect(page.locator("#finder-rail")).toBeVisible();
    // focus returns to the rail CTA that opened it, not the footer trigger
    await expect(page.getByRole("button", { name: "Open word finder" })).toBeFocused();
    await expectNoHorizontalOverflow(page);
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
            .filter((height) => height > 24).length,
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
    // the rail only exists at xl; below it the finder is an in-flow block
    await expect(page.locator("#finder-rail")).not.toBeVisible();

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
