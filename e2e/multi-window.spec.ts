import { expect, test, type Page } from "@playwright/test";

import { editor, replaceAll, saved } from "./helpers";

const openNewWindow = async (page: Page) => {
  const [popup] = await Promise.all([
    page.waitForEvent("popup"),
    page.getByRole("link", { name: "New window" }).click(),
  ]);
  await popup.waitForLoadState("domcontentloaded");
  await expect(popup).toHaveURL(/\/d\/[^/?]+$/);
  await expect(editor(popup)).toBeVisible();
  return popup;
};

test("New window opens a separate blank document and both windows edit independently", async ({
  page,
}) => {
  // an existing document in this window means the new window starts blank
  // instead of taking the first-run sample
  await page.goto("/");
  await expect(editor(page)).toBeVisible();
  await page.goto("/saved");
  const popup = await openNewWindow(page);
  const firstUrl = popup.url();

  // the new window starts blank, not on the first window's document
  await expect(editor(popup)).toHaveText("");
  await popup.locator('[contenteditable="true"]').click();
  await popup.keyboard.type("Level", { delay: 20 });
  await saved(popup, "Level");

  // the first window starts its own document while the popup stays open
  await expect(page.getByRole("button", { name: "New document" })).toBeVisible();
  await page.getByRole("button", { name: "New document" }).click();
  await expect(editor(page)).toBeVisible();
  await page.locator('[contenteditable="true"]').click();
  await page.keyboard.type("Noon", { delay: 20 });
  await saved(page, "Noon");
  expect(page.url()).not.toBe(firstUrl);

  // different documents never raise a conflict banner and keep their text
  await expect(popup.getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(editor(popup)).toContainText("Level");
  await expect(editor(page)).toContainText("Noon");

  // both windows keep their own document across reloads
  await popup.reload();
  await expect(editor(popup)).toContainText("Level");
  await page.reload();
  await expect(editor(page)).toContainText("Noon");

  // the library lists both documents
  await page.goto("/saved");
  await page.getByRole("button", { name: "Drafts", exact: true }).click();
  await expect(page.getByRole("link", { name: "Level", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Noon", exact: true })).toBeVisible();
  await popup.close();
});

test("Open in new window reuses an existing document in a second window", async ({ page }) => {
  await page.goto("/");
  await replaceAll(page, "Level");
  await saved(page, "Level");
  const documentPath = new URL(page.url()).pathname;

  await page.goto("/saved");
  await page.getByRole("button", { name: "Drafts", exact: true }).click();
  const [popup] = await Promise.all([
    page.waitForEvent("popup"),
    page.getByRole("link", { name: /^Open “.*” in a new window$/ }).click(),
  ]);
  await popup.waitForLoadState("domcontentloaded");
  await expect(popup).toHaveURL(new RegExp(`${documentPath}$`));
  await expect(editor(popup)).toContainText("Level");
  // the library stays where it was
  await expect(page).toHaveURL(/\/saved$/);
  await popup.close();
});

test("deleting a document open in another window asks first and the live tab forks a copy", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await replaceAll(page, "level");
  await saved(page, "level");
  const liveUrl = page.url();

  const other = await context.newPage();
  await other.goto("/saved");
  await expect(other.getByRole("heading", { name: "Library" })).toBeVisible();
  await other.getByRole("button", { name: "Drafts", exact: true }).click();

  const deleteButton = other.getByRole("button", { name: /^Delete “/ });
  await deleteButton.click();
  await expect(other.getByText(/This document is open in another tab/)).toBeVisible();
  await expect(other.getByRole("button", { name: "Delete anyway" })).toBeFocused();

  // cancelling keeps the document and returns focus to Delete
  await other.getByRole("button", { name: "Cancel" }).click();
  await expect(other.getByText(/This document is open in another tab/)).toHaveCount(0);
  await expect(deleteButton).toBeFocused();
  await expect(other.getByRole("link", { name: "level", exact: true })).toBeVisible();

  await deleteButton.click();
  await other.getByRole("button", { name: "Delete anyway" }).click();
  await expect(other.getByRole("heading", { name: "Recently deleted" })).toBeVisible();

  // the live tab keeps its editor; its next save meets the trashed record and
  // forks into a fresh copy
  await replaceAll(page, "noon");
  await expect(page.getByText(/changed in another tab/)).toBeVisible();
  expect(page.url()).not.toBe(liveUrl);
  await expect(editor(page)).toContainText("noon");
  await other.close();
});
