import { expect, test, type Page } from "@playwright/test";

import { expectNoHorizontalOverflow } from "./helpers";

// The editor card is the rounded wrapper around the ProseMirror surface.
const editorCard = (page: Page) =>
  page.locator('div.rounded-sheet:has(div[contenteditable="true"])');
const panel = (page: Page) => page.locator("#word-finder-panel");
const finderTrigger = (page: Page) => page.getByRole("button", { name: "Find words" });

// At xl the finder is the editor's permanent 25rem sidebar: no closed state,
// no placeholder, no footer toggle. The rail is always the finder.
test.describe("docked finder", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("is the permanent sidebar, aligned with the editor shell", async ({ page }) => {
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

    // the footer toggle and the close control are for the in-flow panel only
    await expect(finderTrigger(page)).not.toBeVisible();
    await expect(page.getByRole("button", { name: "Close word finder" })).not.toBeVisible();
    await page.keyboard.press("Escape");
    await expect(panel(page)).toBeVisible();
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
