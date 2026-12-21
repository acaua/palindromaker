import { readFile } from "node:fs/promises";

import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { clearEditor, editor, expectNoHorizontalOverflow, replaceAll, saved } from "./helpers";
import { CONTENT_DB_NAME } from "@/lib/content-backend";
import { DOCS_INDEX_KEY } from "@/lib/documents";
import { textToDoc } from "@/lib/share-link";

const PALINDROME = "A man, a plan, a canal: Panama";

const openSaved = async (page: Page) => {
  await page.goto("/saved");
  await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
};

const titleInput = (page: Page) => page.getByLabel("Document title");

test("a document is created, renamed and saved", async ({ page }) => {
  await page.goto("/");
  await replaceAll(page, PALINDROME);
  // the debounced save writes the document into the library
  await saved(page, PALINDROME);

  await titleInput(page).fill("My palindrome");
  await titleInput(page).press("Enter");
  await expect(page).toHaveTitle(/My palindrome/);

  await openSaved(page);
  // a document created by typing is a draft, not part of the saved collection
  await expect(page.getByText(/Nothing saved yet/)).toBeVisible();
  await page.getByRole("button", { name: "View drafts" }).click();
  await expect(page.getByRole("link", { name: "My palindrome", exact: true })).toBeVisible();
  await expect(page.getByText("1 document")).toBeVisible();
  await expect(page.getByText("palindrome", { exact: true })).toBeVisible();

  // the row's star is the explicit save, and its accessible name carries
  // the document title, not a bare "Save" shared with every row
  await page.getByRole("button", { name: /^Save “My palindrome”$/ }).click();
  await expect(page.getByText(/No drafts yet/)).toBeVisible();
  await page.getByRole("button", { name: "Saved", exact: true }).click();
  await expect(page.getByRole("link", { name: "My palindrome", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Remove “.*” from saved$/ })).toBeVisible();

  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});

test("a document past the share cap still saves", async ({ page }) => {
  await page.goto("/");
  await editor(page).click();
  const longText = "a".repeat(2001);
  await page.keyboard.insertText(longText);
  await saved(page, longText);

  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Saved" })).toBeVisible();

  await openSaved(page);
  await expect(page.getByText("1 document")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Remove “.*” from saved$/ })).toBeVisible();
  // the reader loads the document by id, so long documents are readable
  await page.getByRole("button", { name: /^Read “/ }).click();
  await expect(page.getByRole("heading", { name: "Your palindrome" })).toBeVisible();
  // the loading page has a heading, and the loaded reader focuses it
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName ?? "")).toBe("H1");
});

test("the save shortcut does not index an empty document", async ({ page }) => {
  await openSaved(page);
  await page.getByRole("button", { name: "New document" }).click();
  await expect(editor(page)).toBeVisible();
  // the first document in an empty library starts from the sample; clear it
  await clearEditor(page);
  await editor(page).click();
  await page.keyboard.press("ControlOrMeta+s");

  await openSaved(page);
  await expect(page.getByText(/No documents yet/)).toBeVisible();
});

test("versions are captured and restored in place", async ({ page }) => {
  await page.goto("/");
  await replaceAll(page, "guitar solo");
  await saved(page, "guitar solo");

  // an explicit version keeps the test independent of the idle timer
  await page.getByRole("button", { name: "History", exact: true }).click();
  const panel = page.getByRole("region", { name: "Version history" });
  await panel.getByRole("button", { name: "Keep version" }).click();
  await expect(panel.getByText("guitar solo")).toBeVisible();

  await page.getByRole("button", { name: "History", exact: true }).click();
  await replaceAll(page, "guitar solo!");
  await saved(page, "guitar solo!");
  await page.getByRole("button", { name: "History", exact: true }).click();
  await panel.getByRole("button", { name: "Keep version" }).click();

  const entries = panel.getByRole("button", { name: "Restore" });
  await expect(entries).toHaveCount(2);
  await entries.nth(1).click();
  await expect(editor(page)).toContainText("guitar solo");
  await expect(editor(page)).not.toContainText("guitar solo!");
});

test("a new document can be deleted and undone", async ({ page }) => {
  await page.goto("/");
  await replaceAll(page, "noon");
  await saved(page, "noon");
  await page.getByRole("button", { name: "Save", exact: true }).click();

  await openSaved(page);
  await page.getByRole("button", { name: "New document" }).click();
  await expect(editor(page)).toBeVisible();
  await replaceAll(page, "level");
  await saved(page, "level");
  await page.getByRole("button", { name: "Save", exact: true }).click();

  await openSaved(page);
  await expect(page.getByText("2 documents")).toBeVisible();

  await page.getByRole("button", { name: "Delete" }).first().click();
  await expect(page.getByText("1 document")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("2 documents")).toBeVisible();
});

test("a deleted document waits in the trash across a reload", async ({ page }) => {
  await page.goto("/");
  await replaceAll(page, "noon");
  await saved(page, "noon");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Saved" })).toBeVisible();

  await openSaved(page);
  await page.getByRole("button", { name: "Delete" }).first().click();
  await expect(page.getByRole("heading", { name: "Recently deleted" })).toBeVisible();

  // the pointer, not the content, is what a reload has to find
  await page.reload();
  await expect(page.getByRole("heading", { name: "Recently deleted" })).toBeVisible();
  await page.getByRole("button", { name: "Restore" }).click();

  await expect(page.getByRole("link", { name: "noon", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Recently deleted" })).toHaveCount(0);
});

test("a deleted document's URL opens the restore card, not the editor", async ({ page }) => {
  await page.goto("/");
  await replaceAll(page, "noon");
  await saved(page, "noon");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const docPath = new URL(page.url()).pathname;
  await expect(page.getByRole("button", { name: "Saved" })).toBeVisible();

  await openSaved(page);
  await page.getByRole("button", { name: "Delete" }).first().click();
  await expect(page.getByRole("heading", { name: "Recently deleted" })).toBeVisible();

  // the content is still in IndexedDB, but the URL must not edit it back in
  await page.goto(docPath);
  await expect(page.getByRole("heading", { name: "This document was deleted" })).toBeVisible();
  await expect(editor(page)).toHaveCount(0);

  // deleted is not a live document: the brand goes to the Library, not here
  const brand = page.getByRole("link", { name: "Palindromaker" }).first();
  await expect(brand).toHaveAttribute("href", "/saved");
  await brand.click();
  await expect(page).toHaveURL(/\/saved$/);
  await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();

  await page.goto(docPath);
  await expect(page.getByRole("heading", { name: "This document was deleted" })).toBeVisible();
  await page.getByRole("button", { name: "Restore" }).click();
  await expect(editor(page)).toContainText("noon");
});

test("Read then Edit this returns to the document instead of duplicating it", async ({ page }) => {
  await page.goto("/");
  await replaceAll(page, PALINDROME);
  await saved(page, PALINDROME);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Saved" })).toBeVisible();
  const docPath = new URL(page.url()).pathname;

  await openSaved(page);
  await page.getByRole("button", { name: /^Read “/ }).click();
  await expect(page.getByRole("heading", { name: "Your palindrome" })).toBeVisible();
  await expect(page).toHaveTitle(/A man, a plan/);
  await page.getByRole("link", { name: "Edit this" }).click();

  await expect(page).toHaveURL(new RegExp(`${docPath}$`));
  await expect(editor(page)).toContainText(PALINDROME);

  await openSaved(page);
  await expect(page.getByText("1 document")).toBeVisible();
});

test("leaving before the first version does not consume the hint", async ({ page }) => {
  await page.goto("/");
  await replaceAll(page, "level");
  await saved(page, "level");
  const docPath = new URL(page.url()).pathname;
  // under the five-second idle wait: the unmount flush keeps the version but
  // must not mark the one-time hint as seen
  await openSaved(page);
  const seen = await page.evaluate(() => {
    const raw = localStorage.getItem("palindromaker:prefs:v1");
    return raw ? (JSON.parse(raw) as { versionHintSeen?: boolean }).versionHintSeen : undefined;
  });
  expect(seen).not.toBe(true);

  await page.goto(docPath);
  await editor(page).click();
  await page.keyboard.insertText(" more");
  await expect(page.getByText("A version was kept.")).toBeVisible({ timeout: 8000 });
});

test("a titled blank draft has no reader", async ({ page }) => {
  await openSaved(page);
  await page.getByRole("button", { name: "New document" }).click();
  await expect(editor(page)).toBeVisible();
  // the first document in an empty library starts from the sample; clear it
  await clearEditor(page);
  await titleInput(page).fill("Only a title");
  await titleInput(page).press("Enter");

  await openSaved(page);
  await expect(page.getByText(/Nothing saved yet/)).toBeVisible();
  await page.getByRole("button", { name: "View drafts" }).click();
  await expect(page.getByRole("link", { name: "Only a title", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Read “/ })).toHaveCount(0);
});

test("a backup downloads, survives cleared storage and imports with its stars", async ({
  page,
}) => {
  await page.goto("/");
  await replaceAll(page, PALINDROME);
  await saved(page, PALINDROME);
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

  // Clear the metadata and the content database. /about does not touch the
  // document store, so the backend has not lazily opened the DB yet and the
  // delete is not blocked by an open connection.
  await page.evaluate(() => localStorage.clear());
  await page.goto("/about");
  await expect(page.getByRole("heading", { name: "About Palindromaker" })).toBeVisible();
  await page.evaluate(
    (databaseName) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.deleteDatabase(databaseName);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
        request.onblocked = () => reject(new Error("IndexedDB delete blocked"));
      }),
    CONTENT_DB_NAME,
  );
  await page.goto("/saved");
  await expect(page.getByText(/No documents yet/)).toBeVisible();

  await page.getByRole("button", { name: "Import", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  // the native dialog needs its auto margins restored: preflight zeroes them
  const dialogBox = await dialog.boundingBox();
  const viewport = page.viewportSize()!;
  expect(dialogBox).not.toBeNull();
  expect(Math.abs(dialogBox!.x + dialogBox!.width / 2 - viewport.width / 2)).toBeLessThanOrEqual(2);
  expect(Math.abs(dialogBox!.y + dialogBox!.height / 2 - viewport.height / 2)).toBeLessThanOrEqual(
    2,
  );
  await dialog.getByRole("textbox").fill(backup);
  await dialog.getByRole("button", { name: "Import" }).click();

  await expect(page.getByText(/Imported/)).toBeVisible();
  // the import dialog may still be closing, and its textarea holds the same
  // text; the library row's link is the unambiguous assertion
  await expect(page.getByRole("link", { name: PALINDROME, exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Remove “.*” from saved$/ })).toBeVisible();
});

test("the import dialog is centered and scrolls on a short phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 320 });
  await page.goto("/saved");
  await page.getByRole("button", { name: "Import", exact: true }).click();

  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  const box = await dialog.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(375);
  expect(box!.y + box!.height).toBeLessThanOrEqual(320);
  expect(Math.abs(box!.x + box!.width / 2 - 375 / 2)).toBeLessThanOrEqual(2);

  const body = await dialog.evaluate((element) => ({
    client: element.clientHeight,
    scroll: element.scrollHeight,
  }));
  expect(body.scroll).toBeGreaterThan(body.client);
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
        JSON.stringify({ version: 2, revision: "seed-1", text, doc: textToDoc(text) }),
      ],
    );

    await page.goto("/saved");
    await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
    await expect(page.getByText(PALINDROME)).toBeVisible();
    await expectNoHorizontalOverflow(page);

    for (const name of ["New document", "Back up", "Import"]) {
      const box = await page.getByRole("button", { name, exact: true }).boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
    for (const name of [/^Read “/, /^Delete “/]) {
      const box = await page.getByRole("button", { name }).first().boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }

    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  });
});
