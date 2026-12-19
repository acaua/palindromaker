import { expect, test, type Page } from "@playwright/test";

import { editor } from "./helpers";

const finderTrigger = (page: Page) => page.getByRole("button", { name: "Find words" });
const openFinder = async (page: Page) => {
  await expect(editor(page)).toBeVisible();
  const panel = page.locator("#word-finder-panel");
  if (await panel.isVisible()) return;
  await finderTrigger(page).click();
  await expect(panel).toBeVisible();
};

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("word finder results can be paged and selected by keyboard", async ({ page }) => {
  await openFinder(page);
  const searchInput = page.locator('input[aria-label="search words"]');
  await page.locator('select[aria-label="dictionary language"]').selectOption("en");
  await searchInput.fill("a");

  const scroller = page.locator('div[aria-label="results"]');
  const rows = page.locator('[aria-label="results"] [role="listitem"]');
  await expect(rows.first()).toContainText("a");

  // tab from the search field through the language and mode controls into
  // the focusable result scroller
  await searchInput.focus();
  for (let index = 0; index < 5; index += 1) await page.keyboard.press("Tab");
  await expect(scroller).toBeFocused();

  const scrollTop = () => scroller.evaluate((element) => element.scrollTop);
  await page.keyboard.press("PageDown");
  await expect.poll(scrollTop).toBeGreaterThan(100);
  await expect(scroller).toBeFocused();

  await page.keyboard.press("End");
  await expect.poll(scrollTop).toBeGreaterThan(100_000);
  await expect(scroller).toBeFocused();

  await page.keyboard.press("Home");
  await expect.poll(scrollTop).toBe(0);
  await expect(scroller).toBeFocused();

  await page.keyboard.press("PageDown");
  await expect.poll(scrollTop).toBeGreaterThan(100);
  await expect(scroller).toBeFocused();
  // wait for the virtualizer to update its window: overscan rows above the
  // viewport leave the tab order before Tab enters the visible rows
  await expect(rows.first().locator("button")).toHaveAttribute("tabindex", "-1");

  // Tab enters the rows of the new window; a row beyond the first page can
  // be activated with Enter and inserts its word into the editor
  await page.keyboard.press("Tab");
  const active = page.locator(":focus");
  const activeRow = active.locator("xpath=ancestor::*[@role='listitem']");
  await expect(activeRow).toHaveCount(1);
  expect(Number(await activeRow.getAttribute("aria-posinset"))).toBeGreaterThan(1);
  const word = ((await active.locator("span").first().textContent()) ?? "").trim();
  expect(word).not.toBe("");

  await page.keyboard.press("Enter");
  await expect(editor(page)).toBeFocused();
  await expect(editor(page)).toContainText(word);
});
