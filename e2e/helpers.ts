import { expect, type Locator, type Page } from "@playwright/test";

export const editor = (page: Page) => page.locator('[contenteditable="true"]');

// a /p#t= share link for the given text
export const shareUrl = (text: string) => `http://localhost:5173/p#t=${encodeURIComponent(text)}`;

// the reader is static semantic text with an aria-label + role=region
// (reader.tsx), the stable way to scope it and its decorations
export const reader = (page: Page) => page.getByRole("region", { name: "Shared palindrome" });

// the curve joining a word to its mirror, in the editor or the reader
export const arc = (page: Page) => page.locator("[data-mirror-arc] [data-curve]");

// long enough to put its first and last words on distant lines
export const LONG_TEXT =
  "Doc, note: I dissent. A fast never prevents a fatness. I diet on cod. Was it a car or a cat I saw? Doc, note: I dissent. A fast never prevents a fatness. I diet on cod.";

// In the reader, an arc between distant lines is kept off the letters by
// outlines, which must break their lines where the text does.
export async function expectOutlinesToFit(page: Page, behindText: boolean) {
  const [text, outlines] = await page.evaluate(() =>
    ['[role="region"] p', "[data-mirror-arc] [data-text]"].map((selector) =>
      [...document.querySelectorAll(selector)].map((element) =>
        Math.round(element.getBoundingClientRect().height),
      ),
    ),
  );
  expect(outlines).toEqual(behindText ? text : []);
}

// ProseMirror needs realistic keystroke pacing for its selection sync to
// keep up with synthetic CDP input
export async function clearEditor(page: Page) {
  const editable = editor(page);
  await editable.click();
  await page.keyboard.press("End");
  await page.waitForTimeout(100);
  // bound the loop to the current text; textContent drops the "\n"
  // between blocks, so keep a margin for paragraph separators
  const length = ((await editable.textContent()) ?? "").length;
  for (let i = 0; i < length + 5; i++) {
    await page.keyboard.press("Backspace");
    await page.waitForTimeout(15);
  }
}

// By attribute, since the label follows the language.
export const mirrorSwitch = (page: Page) => page.locator("[data-mirror-switch]");

// A first visit mirrors what is typed; a test that types a whole text itself
// switches that off first.
export async function writeFreely(page: Page) {
  const mirror = mirrorSwitch(page);
  if ((await mirror.getAttribute("aria-checked")) === "true") await mirror.click();
  await expect(mirror).toHaveAttribute("aria-checked", "false");
}

// a blank page's example, for tests that need some finished palindrome
export const loadExample = (page: Page) =>
  page.getByRole("button", { name: "Try an example" }).click();

// Redo, the favorite and History live behind the card's More button
export async function chooseMore(
  page: Page,
  name: "Redo" | "Add to favorites" | "Remove from favorites" | "History",
) {
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("button", { name, exact: true }).click();
}

// Read, New window and Delete live behind a library card's ⋯; the newest
// document's here
export const openActions = (page: Page) =>
  page
    .getByRole("button", { name: /^Actions for “/ })
    .first()
    .click();

export async function deleteNewest(page: Page) {
  await openActions(page);
  await page.getByRole("button", { name: /^Delete “/ }).click();
}

// the save shortcut writes at once and keeps the reading in the history,
// without waiting for the idle timer
export async function keepVersion(page: Page) {
  await editor(page).focus();
  await page.keyboard.press("ControlOrMeta+s");
  await expect(page.getByText("Saved. This version is in your history.")).toBeVisible();
}

export async function typeText(page: Page, text: string) {
  await page.keyboard.type(text, { delay: 30 });
}

export async function replaceAll(page: Page, text: string) {
  await writeFreely(page);
  await clearEditor(page);
  await typeText(page, text);
}

// the debounced save is what cross-tab reactions (reload, another tab)
// are driven by; poll the content store until this text has landed
export const saved = (page: Page, text: string) =>
  expect
    .poll(() =>
      page.evaluate(async (value) => {
        const database = await new Promise<IDBDatabase>((resolve, reject) => {
          // no version: open the latest, or create it with the stores the app
          // expects. Asking for version 1 explicitly could create a storeless
          // database that the app (also version 1) would never upgrade.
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
          const documents = await new Promise<string[]>((resolve, reject) => {
            const transaction = database.transaction("docs", "readonly");
            const request = transaction.objectStore("docs").getAll();
            request.onsuccess = () => resolve(request.result as string[]);
            request.onerror = () => reject(request.error);
          });
          return documents.some((raw) => {
            try {
              return (JSON.parse(raw) as { text?: string }).text?.includes(value) === true;
            } catch {
              return raw.includes(value);
            }
          });
        } finally {
          database.close();
        }
      }, text),
    )
    .toBe(true);

// no horizontal overflow: a 1px tolerance absorbs subpixel rounding
export async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
}

// the post reader's thread section only mounts once its one-pixel sentinel
// nears the viewport, so a test must reach the end of the page before looking
// for it
export const scrollToEnd = (page: Page) =>
  page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));

export type { Locator };

// An accessibility audit has to measure settled colors, not a frame of a fade
// such as Share's when it becomes available.
export const animationsDone = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(
        () =>
          document.getAnimations().filter((animation) => animation.playState === "running").length,
      ),
    )
    .toBe(0);
