import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import {
  animationsDone,
  editor,
  loadExample,
  expectNoHorizontalOverflow,
  reader,
  replaceAll,
  saved,
  shareUrl,
  typeText,
} from "./helpers";
import { SAMPLE_CONTENT } from "@/lib/sample";

// clipboard access has to be granted for the suite to observe what the
// app's clipboard writes actually land
test.use({ permissions: ["clipboard-read", "clipboard-write"] });

const shareButton = (page: Page) => page.getByRole("button", { name: "Share" });

// open the share disclosure and the image dialog it fronts; the dialog chunk
// is lazy, so the first click also loads it
const openImageDialog = async (page: Page) => {
  await shareButton(page).click();
  await page.getByRole("button", { name: "Create image" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  return dialog;
};

// the status line is plain text (role + color class), which sets it
// apart from other green text
const greenStatus = (page: Page) => page.locator('span[role="status"].text-second');

// the letter marks live inside the text
const readerDecoration = (page: Page, className: string) =>
  reader(page).locator(`span.${className}`);

// the clipboard read races the copy; poll until it agrees
const clipboard = (page: Page) =>
  expect.poll(() => page.evaluate(() => navigator.clipboard.readText()));

test("share copies a /p link for the current palindrome", async ({ page }) => {
  await page.goto("/");
  await loadExample(page);

  await shareButton(page).click();
  await page.getByRole("button", { name: "Copy link" }).click();

  // the feedback is a label swap that renames the trigger: locate by the
  // copied name (locating by the resting name would re-resolve only once
  // the label has flipped back, and never see the flip)
  const copied = page.getByRole("button", { name: /Copied!/i });
  await expect(copied).toBeVisible();
  await clipboard(page).toBe(shareUrl(SAMPLE_CONTENT));
  // the feedback is transient
  await expect(copied).toBeHidden({ timeout: 4000 });
});

test("the share menu passes the accessibility audit", async ({ page }) => {
  await page.goto("/");
  await loadExample(page);
  await shareButton(page).click();
  await expect(page.getByRole("button", { name: "Copy link" })).toBeVisible();
  await animationsDone(page);

  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});

test("share is disabled while the text is not a palindrome", async ({ page }) => {
  await page.goto("/");
  await replaceAll(page, "hello world");

  await expect(shareButton(page)).toBeDisabled();
  await expect(shareButton(page)).toHaveAttribute("title", /isn’t a palindrome yet/);
});

test("share is disabled for the empty editor despite its vacuous palindrome", async ({ page }) => {
  await page.goto("/");
  await expect(editor(page)).toHaveText("");

  await expect(shareButton(page)).toBeDisabled();
});

test("the image dialog stays usable on a short phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 320 });
  await page.goto("/");
  await loadExample(page);
  const dialog = await openImageDialog(page);

  // footer actions stay visible and tappable without scrolling
  const download = dialog.getByRole("button", { name: "Download PNG" });
  await expect(download).toBeVisible();
  const box = await download.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);

  // the taller controls live inside the dialog's scrollable body
  const look = dialog.getByLabel("Violet");
  await look.scrollIntoViewIfNeeded();
  await look.check();
  await expect(look).toBeChecked();
  await expectNoHorizontalOverflow(page);
});

test("share as image opens a card and downloads it", async ({ page }) => {
  await page.goto("/");
  await loadExample(page);
  const dialog = await openImageDialog(page);
  const canvas = dialog.locator("canvas");

  await expect(canvas).toHaveAttribute("width", "1080");
  await expect(canvas).toHaveAttribute("height", "1350");
  // the card was actually painted
  const painted = await canvas.evaluate((element) => {
    const node = element as HTMLCanvasElement;
    const context = node.getContext("2d");
    if (!context) return false;
    const { data } = context.getImageData(0, 0, node.width, node.height);
    let dark = 0;
    for (let index = 0; index < data.length; index += 4) {
      if (data[index] < 40 && data[index + 1] < 40 && data[index + 2] < 40) dark += 1;
    }
    return dark > 500;
  });
  expect(painted).toBe(true);

  // QR codes are opt-in: the bottom-right QR area stays clean until asked
  const qrInk = () =>
    canvas.evaluate((element) => {
      const node = element as HTMLCanvasElement;
      const context = node.getContext("2d");
      if (!context) return -1;
      const { data } = context.getImageData(752, 1022, 240, 240);
      let dark = 0;
      for (let index = 0; index < data.length; index += 4) {
        if (data[index] < 40 && data[index + 1] < 40 && data[index + 2] < 40) dark += 1;
      }
      return dark;
    });
  const qrToggle = dialog.getByRole("checkbox", { name: "Add QR code" });
  await expect(qrToggle).not.toBeChecked();
  expect(await qrInk()).toBe(0);
  await qrToggle.check();
  await expect.poll(qrInk).toBeGreaterThan(1000);

  await dialog.getByLabel("Landscape (16:9)").check();
  await expect(canvas).toHaveAttribute("width", "1200");
  await expect(canvas).toHaveAttribute("height", "630");

  const downloadPromise = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Download PNG" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("palindromaker.png");

  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);

  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
  await expect(shareButton(page)).toBeFocused();
});

test("copy image reports a completed write", async ({ page }) => {
  await page.goto("/");
  await loadExample(page);
  const dialog = await openImageDialog(page);

  await dialog.getByRole("button", { name: "Copy image" }).click();

  // the label only flips after the clipboard write resolves
  await expect(dialog.getByRole("button", { name: "Image copied!" })).toBeVisible();
});

test("Escape closes the image dialog and returns focus to Share", async ({ page }) => {
  await page.goto("/");
  await loadExample(page);
  const dialog = await openImageDialog(page);

  await page.keyboard.press("Escape");

  await expect(dialog).toBeHidden();
  await expect(shareButton(page)).toBeFocused();
});

test("clicking the backdrop closes the image dialog", async ({ page }) => {
  await page.goto("/");
  await loadExample(page);
  const dialog = await openImageDialog(page);

  await page.mouse.click(8, 8);

  await expect(dialog).toBeHidden();
  await expect(shareButton(page)).toBeFocused();
});

test("an astral-letter palindrome round-trips through reader and editor", async ({ page }) => {
  const text = "𐐀𐐀";

  await page.goto(shareUrl(text));
  await expect(reader(page)).toContainText(text);
  await expect(greenStatus(page)).toContainText("Palindrome");

  await page.getByRole("link", { name: "Edit this" }).click();
  await expect(editor(page)).toContainText(text);
  await expect(greenStatus(page)).toContainText("Palindrome");
});

test("the shared link opens the protective reader", async ({ page }) => {
  await page.goto(shareUrl(SAMPLE_CONTENT));

  await expect(reader(page)).toContainText(SAMPLE_CONTENT);
  // no editable surface at all: read-only is structural now, so there is no
  // mutation path left to shield
  await expect(page.locator("[contenteditable]")).toHaveCount(0);
  // no editor chrome: the status bar stays home
  await expect(shareButton(page)).toHaveCount(0);
  await expect(page.getByText("Find words")).toHaveCount(0);
  // both center blocks survive the round-trip
  await expect(
    readerDecoration(page, "letter-center-first, [data-step].letter-center-second"),
  ).toHaveCount(2);
});

test("copy text puts the plain text on the clipboard", async ({ page }) => {
  await page.goto(shareUrl(SAMPLE_CONTENT));

  await page.getByRole("button", { name: "Copy text" }).click();

  await clipboard(page).toBe(SAMPLE_CONTENT);
});

test("edit this carries the fragment into the editor and saves the first edit", async ({
  page,
}) => {
  await page.goto(shareUrl(SAMPLE_CONTENT));
  await page.getByRole("link", { name: "Edit this" }).click();

  // the shared text becomes its own document, and the fragment is consumed
  await expect(editor(page)).toContainText(SAMPLE_CONTENT);
  await expect(page).toHaveURL(/\/d\/[^/]+$/);
  expect(page.url()).not.toContain("t=");
  await expect(greenStatus(page)).toBeVisible();

  // editing the shared text persists in that document
  await typeText(page, "!");
  await saved(page, "!");
  await page.reload();
  await expect(editor(page)).toContainText(SAMPLE_CONTENT);
});

test("a broken link gets the friendly empty card and a way back", async ({ page }) => {
  await page.goto("/p");

  await expect(page.getByRole("heading", { name: "Nothing shared here" })).toBeVisible();
  await page.getByRole("link", { name: "Make your own palindrome" }).click();
  await expect(editor(page)).toBeVisible();

  // malformed or over-long fragments count as broken too
  for (const url of ["http://localhost:5173/p#t=%80", shareUrl("a".repeat(2001))]) {
    await page.goto(url);
    await expect(page.getByRole("heading", { name: "Nothing shared here" })).toBeVisible();
  }
});

test("multi-paragraph palindromes round-trip through the fragment", async ({ page }) => {
  // two copies of the same palindrome join into one; empty paragraphs on
  // the edges are the accepted round-trip loss and none are involved here
  await page.goto(shareUrl(`${SAMPLE_CONTENT}\n${SAMPLE_CONTENT}`));

  const view = reader(page);
  await expect(view.locator("p")).toHaveCount(2);
  // the junction pair is the center
  await expect(
    readerDecoration(page, "letter-center-first, [data-step].letter-center-second"),
  ).toHaveCount(2);
});

test("the reader passes the accessibility audit", async ({ page }) => {
  await page.goto(shareUrl(SAMPLE_CONTENT));

  // the reader is a lazy route: audit it once the page, not the pending
  // skeleton, is on screen
  await expect(page.getByRole("heading", { name: "A shared palindrome" })).toBeVisible();
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});
