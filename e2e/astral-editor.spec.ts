import { expect, test, type Page } from "@playwright/test";

import { clearEditor, editor, writeFreely } from "./helpers";

const greenStatus = (page: Page) => page.locator('span[role="status"].text-green-700');

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("keeps astral letters whole and mirrors them while editing", async ({ page }) => {
  await writeFreely(page);
  await page.keyboard.insertText("𐐀𐐁𐐀");

  const editable = editor(page);
  await expect(editable).toContainText("𐐀𐐁𐐀");
  await expect(greenStatus(page)).toContainText("Palindrome");
  // the center decoration must cover the whole astral letter, not half of
  // its surrogate pair (which rendered as replacement glyphs)
  await expect(editable.locator("span.pm-center1.pm-center2")).toHaveText("𐐁");
  expect(await editable.textContent()).not.toContain("\uFFFD");

  // start from empty, turn mirror editing on, then type an ordinary letter
  // followed by an astral one: the astral letter must be mirrored too.
  // clearEditor is platform-neutral (Meta+A is not select-all on Linux CI).
  await clearEditor(page);
  const mirror = page.getByRole("button", { name: "Mirror as I type" });
  if ((await mirror.getAttribute("aria-pressed")) !== "true") await mirror.click();
  await page.keyboard.type("a");
  await page.keyboard.insertText("𐐀");
  await expect(editable).toHaveText("𐐀a𐐀");
  await expect(greenStatus(page)).toContainText("Palindrome");

  // backspacing the final astral letter removes its astral mirror as well
  await page.keyboard.press("Backspace");
  await expect(editable).toHaveText("a");
});
