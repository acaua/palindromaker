import { readFile } from "node:fs/promises";

import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { chooseMore, editor, keepVersion, replaceAll, saved } from "./helpers";

const PALINDROME = "A man, a plan, a canal: Panama";

const openHistory = async (page: Page) => {
  await chooseMore(page, "History");
  const panel = page.getByRole("region", { name: "Version history" });
  await expect(panel).toBeVisible();
  return panel;
};

const seedStoredDocument = async (page: Page, id: string, raw: string) => {
  await page.goto("/about");
  await page.evaluate(
    async ({ id, raw }) => {
      const database = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("palindromaker:contents");
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains("docs")) db.createObjectStore("docs");
          if (!db.objectStoreNames.contains("versions")) db.createObjectStore("versions");
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        await new Promise<void>((resolve, reject) => {
          const transaction = database.transaction("docs", "readwrite");
          transaction.objectStore("docs").put(raw, id);
          transaction.oncomplete = () => resolve();
          transaction.onerror = () => reject(transaction.error);
        });
      } finally {
        database.close();
      }
    },
    { id, raw },
  );
};

test("a version kept with the save shortcut survives a reload", async ({ page }) => {
  await page.goto("/");
  await replaceAll(page, "guitar solo");
  await keepVersion(page);

  await page.reload();
  await expect(editor(page)).toContainText("guitar solo");
  const panel = await openHistory(page);
  await expect(panel.getByRole("button", { name: "Restore" })).toHaveCount(1);
});

test("breaking a palindrome offers the kept version and restores it", async ({ page }) => {
  await page.goto("/");
  await replaceAll(page, PALINDROME);
  await saved(page, PALINDROME);

  await keepVersion(page);

  await editor(page).click();
  await page.keyboard.press("End");
  await page.keyboard.type("x", { delay: 30 });

  await expect(page.getByText(/That was a palindrome/)).toBeVisible();
  await page.getByRole("button", { name: "Restore", exact: true }).click();
  await expect(editor(page)).toContainText(PALINDROME);
  await expect(page.getByText(/That was a palindrome/)).toHaveCount(0);
});

test("dismissing the palindrome restore strip keeps it hidden", async ({ page }) => {
  await page.goto("/");
  await replaceAll(page, PALINDROME);
  await saved(page, PALINDROME);

  await keepVersion(page);

  await editor(page).click();
  await page.keyboard.press("End");
  await page.keyboard.type("x", { delay: 30 });
  await expect(page.getByText(/That was a palindrome/)).toBeVisible();

  await page.getByRole("button", { name: "Dismiss", exact: true }).click();
  await expect(page.getByText(/That was a palindrome/)).toHaveCount(0);
});

test("an old backup shows a suggestion that clears after a fresh backup", async ({ page }) => {
  await page.goto("/");
  await replaceAll(page, "noon");
  await saved(page, "noon");

  const old = new Date(Date.now() - 31 * 86_400_000).toISOString();
  await page.evaluate((at) => {
    const key = "palindromaker:docs:v1";
    const raw = localStorage.getItem(key);
    if (!raw) return;
    const index = JSON.parse(raw) as { lastBackupAt?: string | null };
    index.lastBackupAt = at;
    localStorage.setItem(key, JSON.stringify(index));
  }, old);

  await page.goto("/saved");
  await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
  await expect(page.getByText(/It has been a while since your last backup/)).toBeVisible();

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Back up" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.json$/);
  await expect(page.getByText(/It has been a while since your last backup/)).toHaveCount(0);
});

test("a schema-invalid document downloads its raw JSON unchanged", async ({ page }) => {
  const raw = JSON.stringify({
    version: 2,
    revision: "rev-bad",
    text: "Level",
    doc: { type: "doc", content: [{ type: "bogus" }] },
  });
  await seedStoredDocument(page, "bad-id", raw);

  await page.goto("/d/bad-id");
  await expect(page.getByRole("heading", { name: "Document not found" })).toBeVisible();
  await expect(page.getByText(/stored in this browser/)).toBeVisible();

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download JSON" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("palindromaker-bad-id-raw.json");
  const path = await download.path();
  expect(await readFile(path!, "utf8")).toBe(raw);
});

test("an unreadable document still offers its raw bytes", async ({ page }) => {
  await seedStoredDocument(page, "broken-id", "{not json");

  await page.goto("/d/broken-id");
  await expect(page.getByRole("heading", { name: "Document not found" })).toBeVisible();

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download JSON" }).click();
  const download = await downloadPromise;
  const path = await download.path();
  expect(await readFile(path!, "utf8")).toBe("{not json");
});
