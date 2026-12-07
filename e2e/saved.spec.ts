import { readFile } from "node:fs/promises";

import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { editor, expectNoHorizontalOverflow, replaceAll } from "./helpers";
import { DOCS_INDEX_KEY } from "@/lib/documents";
import { LEGACY_DOC_KEY } from "@/lib/persistence";
import { textToDoc } from "@/lib/share-link";

const PALINDROME = "A man, a plan, a canal: Panama";

const openSaved = async (page: Page) => {
  await page.goto("/saved");
  await expect(page.getByRole("heading", { name: "My palindromes" })).toBeVisible();
};

const titleInput = (page: Page) => page.getByLabel("Document title");

test("the live document migrates into the library", async ({ page }) => {
  await page.addInitScript(
    ([key, value]) => localStorage.setItem(key, value),
    [LEGACY_DOC_KEY, JSON.stringify(textToDoc(PALINDROME))],
  );

  await page.goto("/");
  await expect(editor(page)).toContainText(PALINDROME);
  await expect(page).toHaveURL(/\/d\/[^/]+$/);

  await openSaved(page);
  await expect(page.getByText("1 document")).toBeVisible();
  await expect(page.getByText(PALINDROME)).toBeVisible();
  // the migrated document is starred so pruning can never take it
  await expect(page.getByRole("button", { name: "Remove from saved" })).toBeVisible();
});

test("a document is created, renamed and saved", async ({ page }) => {
  await page.goto("/");
  await replaceAll(page, PALINDROME);
  // the debounced save writes the document into the library
  await page.waitForTimeout(900);

  await titleInput(page).fill("My palindrome");
  await titleInput(page).press("Enter");
  await page.waitForTimeout(200);

  await openSaved(page);
  await expect(page.getByRole("link", { name: "My palindrome", exact: true })).toBeVisible();
  await expect(page.getByText("1 document")).toBeVisible();
  await expect(page.getByText("palindrome", { exact: true })).toBeVisible();

  // the row's star is the explicit save
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Remove from saved" })).toBeVisible();
  await expect(page.getByRole("link", { name: "My palindrome", exact: true })).toBeVisible();

  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});

test("a document past the share cap still saves", async ({ page }) => {
  await page.goto("/");
  await editor(page).click();
  await page.keyboard.insertText("a".repeat(2001));
  await page.waitForTimeout(900);

  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Saved" })).toBeVisible();

  await openSaved(page);
  await expect(page.getByText("1 document")).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove from saved", exact: true })).toBeVisible();
  // the reader has a 2000-character cap; the library row must not offer it
  await expect(page.getByRole("button", { name: "Read", exact: true })).toHaveCount(0);
});

test("the save shortcut does not index an empty document", async ({ page }) => {
  await openSaved(page);
  await page.getByRole("button", { name: "New document" }).click();
  await expect(editor(page)).toBeVisible();
  await editor(page).click();
  await page.keyboard.press("ControlOrMeta+s");

  await openSaved(page);
  await expect(page.getByText(/No documents yet/)).toBeVisible();
});

test("versions are captured and restored in place", async ({ page }) => {
  await page.goto("/");
  await replaceAll(page, "guitar solo");
  await page.waitForTimeout(900);

  // an explicit version keeps the test independent of the idle timer
  await page.getByRole("button", { name: "History", exact: true }).click();
  const panel = page.getByRole("region", { name: "Version history" });
  await panel.getByRole("button", { name: "Save version" }).click();
  await expect(panel.getByText("guitar solo")).toBeVisible();

  await page.getByRole("button", { name: "History", exact: true }).click();
  await replaceAll(page, "guitar solo!");
  await page.waitForTimeout(900);
  await page.getByRole("button", { name: "History", exact: true }).click();
  await panel.getByRole("button", { name: "Save version" }).click();

  const entries = panel.getByRole("button", { name: "Restore" });
  await expect(entries).toHaveCount(2);
  await entries.nth(1).click();
  await expect(editor(page)).toContainText("guitar solo");
  await expect(editor(page)).not.toContainText("guitar solo!");
});

test("a new document can be deleted and undone", async ({ page }) => {
  await page.goto("/");
  await replaceAll(page, "noon");
  await page.waitForTimeout(900);

  await openSaved(page);
  await page.getByRole("button", { name: "New document" }).click();
  await expect(editor(page)).toBeVisible();
  await replaceAll(page, "level");
  await page.waitForTimeout(900);

  await openSaved(page);
  await expect(page.getByText("2 documents")).toBeVisible();

  await page.getByRole("button", { name: "Delete" }).first().click();
  await expect(page.getByText("1 document")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("2 documents")).toBeVisible();
});

test("a backup downloads, survives cleared storage and imports with its stars", async ({
  page,
}) => {
  await page.goto("/");
  await replaceAll(page, PALINDROME);
  await page.waitForTimeout(900);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Saved" })).toBeVisible();

  await openSaved(page);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Back up" }).click(),
  ]);
  const path = await download.path();
  expect(path).not.toBeNull();
  const backup = await readFile(path!, "utf8");
  expect(JSON.parse(backup).format).toBe("palindromaker-documents");

  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByText(/No documents yet/)).toBeVisible();

  await page.getByRole("button", { name: "Import" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox").fill(backup);
  await dialog.getByRole("button", { name: "Import" }).click();

  await expect(page.getByText(/Imported/)).toBeVisible();
  await expect(page.getByText(PALINDROME)).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove from saved" })).toBeVisible();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 667 } });

  test("the library fits and stays tappable", async ({ page }) => {
    const text = PALINDROME;
    await page.addInitScript(
      ([indexKey, index, docId, doc]) => {
        localStorage.setItem(indexKey, index);
        localStorage.setItem(`palindromaker:doc:${docId}:v1`, doc);
      },
      [
        DOCS_INDEX_KEY,
        JSON.stringify({
          version: 1,
          documents: [
            {
              id: "one",
              title: null,
              preview: text,
              isPalindrome: true,
              letterCount: 26,
              textLength: text.length,
              createdAt: "2026-12-01T10:00:00.000Z",
              updatedAt: "2026-12-01T10:00:00.000Z",
              starred: true,
              versionCount: 2,
              versionBytes: 40,
            },
          ],
          lastBackupAt: null,
        }),
        "one",
        JSON.stringify({ version: 1, text, doc: textToDoc(text) }),
      ],
    );

    await page.goto("/saved");
    await expect(page.getByRole("heading", { name: "My palindromes" })).toBeVisible();
    await expect(page.getByText(PALINDROME)).toBeVisible();
    await expectNoHorizontalOverflow(page);

    for (const name of ["New document", "Back up", "Import"]) {
      const box = await page.getByRole("button", { name, exact: true }).boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
    for (const name of ["Read", "Delete"]) {
      const box = await page.getByRole("button", { name, exact: true }).first().boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }

    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  });
});
