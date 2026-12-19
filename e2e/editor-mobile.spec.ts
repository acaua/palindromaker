import { expect, test } from "@playwright/test";

import { editor } from "./helpers";

// The editor autofocuses on a fine pointer, but a phone must not raise its
// software keyboard the moment a saved document opens.
test("opening a document does not focus the editor on a phone", async ({ page }) => {
  test.skip(test.info().project.name !== "mobile", "phone-only behavior");

  await page.goto("/");
  const editable = editor(page);
  await expect(editable).toBeVisible();
  // give any focus effect a beat to run before asserting it did not
  await page.waitForTimeout(150);
  await expect(editable).not.toBeFocused();
});
