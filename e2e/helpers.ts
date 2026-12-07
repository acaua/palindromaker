import { expect, type Locator, type Page } from "@playwright/test";

export const editor = (page: Page) => page.locator('[contenteditable="true"]');

// a /p#t= share link for the given text
export const shareUrl = (text: string) => `http://localhost:5173/p#t=${encodeURIComponent(text)}`;

// the reader is static semantic text with an aria-label + role=region
// (reader.tsx), the stable way to scope it and its decorations
export const reader = (page: Page) => page.getByRole("region", { name: "Shared palindrome" });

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

export async function typeText(page: Page, text: string) {
  await page.keyboard.type(text, { delay: 30 });
}

export async function replaceAll(page: Page, text: string) {
  await clearEditor(page);
  await typeText(page, text);
}

// the debounced save is what cross-tab reactions (reload, another tab)
// are driven by; poll storage until this text has landed
export const saved = (page: Page, text: string) =>
  expect
    .poll(() =>
      page.evaluate((value) => {
        for (let index = 0; index < localStorage.length; index += 1) {
          const key = localStorage.key(index);
          if (
            key?.startsWith("palindromaker:doc:") &&
            (localStorage.getItem(key) ?? "").includes(value)
          ) {
            return true;
          }
        }
        return false;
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
