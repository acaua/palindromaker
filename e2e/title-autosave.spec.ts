import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("a title saves while typing without blurring the field", async ({ page }) => {
  const title = page.getByRole("textbox", { name: "Document title" });
  await title.click();
  await title.pressSequentially("My kept title");
  // no blur: the debounced save alone updates the tab title
  await expect(page).toHaveTitle("My kept title · Palindromaker");
  await expect(title).toHaveValue("My kept title");

  await page.reload();
  await expect(page.getByRole("textbox", { name: "Document title" })).toHaveValue("My kept title");
});
