import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { SAMPLE_CONTENT } from "@/lib/sample";
import { editor, loadExample, reader, replaceAll, shareUrl } from "./helpers";

// A small cross-browser contract: the core editor, mirror editing, the
// reader and the automatic accessibility audit. The full suite stays on
// Chromium; Firefox, WebKit and mobile Safari run this file only.
const greenStatus = (page: Page) => page.locator('span[role="status"].text-green-700');
const lettersLeft = (page: Page) => page.locator("[data-letters-left]");

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("starts blank and offers an example", async ({ page }) => {
  await expect(editor(page)).toHaveText("");
  await loadExample(page);
  await expect(editor(page)).toContainText(SAMPLE_CONTENT);
  await expect(greenStatus(page)).toBeVisible();
});

test("tracks a palindrome and a break", async ({ page }) => {
  await replaceAll(page, "hello world");
  await expect(lettersLeft(page)).toBeVisible();

  await replaceAll(page, "Never odd or even");
  await expect(greenStatus(page)).toBeVisible();
});

test("mirror editing keeps the text a palindrome", async ({ page }) => {
  await replaceAll(page, "aba");
  await page.getByRole("button", { name: /mirror as i type/i }).click();
  await editor(page).focus();
  await page.keyboard.press("End");
  await page.keyboard.type("x", { delay: 40 });

  await expect(editor(page)).toHaveText("xabax");
  await expect(greenStatus(page)).toBeVisible();
});

test("a /p link opens the static reader", async ({ page }) => {
  await page.goto(shareUrl("Never odd or even"));
  await expect(reader(page)).toContainText("Never odd or even");
});

test("the editor has no automatically detectable accessibility violations", async ({ page }) => {
  await expect(editor(page)).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});
