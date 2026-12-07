import { expect, test, type Page } from "@playwright/test";

import { expectNoHorizontalOverflow } from "./helpers";

// The editor card is the rounded wrapper around the ProseMirror surface.
const editorCard = (page: Page) => page.locator('div.rounded-xl:has(div[contenteditable="true"])');
const panel = (page: Page) => page.locator("#word-finder-panel");
const finderTrigger = (page: Page) => page.getByRole("button", { name: "Find words" });

// The finder docks only when the editor (48rem) and the panel (25rem) both
// fit. Before this, the md breakpoint reserved the panel's width and squeezed
// the editor to ~350px on tablets.
test.describe("docked finder", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("keeps the editor at its full width beside a fixed panel", async ({ page }) => {
    await page.goto("/");
    // a first visit lands in the editor, not beside an empty dock
    await expect(panel(page)).toHaveCount(0);
    await finderTrigger(page).click();
    await expect(panel(page)).toBeVisible();

    expect(await panel(page).evaluate((element) => getComputedStyle(element).position)).toBe(
      "fixed",
    );
    const card = await editorCard(page).boundingBox();
    expect(card).not.toBeNull();
    expect(card!.width).toBeGreaterThanOrEqual(760);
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
