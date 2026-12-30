import { expect, test, type Page } from "@playwright/test";

import { editor, loadExample, replaceAll, typeText } from "./helpers";

const arc = (page: Page) => page.locator("[data-mirror-arc] [data-curve]");

// the browser's own caret, `letters` characters into the text
const moveCaret = async (page: Page, letters: number) => {
  await editor(page).focus();
  // the editor may still be placing its own caret after loading a text
  await expect(async () => {
    await page.evaluate(() => {
      getSelection()!.collapse(document.querySelector('[contenteditable="true"] p'), 0);
    });
    await expect(editor(page).locator("p > :first-child")).toHaveClass(/letter-pivot/, {
      timeout: 200,
    });
  }).toPass({ timeout: 5000 });
  for (let i = 0; i < letters; i++) {
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(20);
  }
};

test("moving the caret shows the arc at once, and a selection or lone center has none", async ({
  page,
}) => {
  await page.goto("/");
  await replaceAll(page, "level");
  await moveCaret(page, 1);
  await expect(arc(page)).toHaveCount(1, { timeout: 400 });

  // "v" mirrors itself
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(arc(page)).toHaveCount(0);

  await page.keyboard.press("ArrowRight");
  await expect(arc(page)).toHaveCount(1);
  await page.keyboard.press("Shift+ArrowLeft");
  await expect(arc(page)).toHaveCount(0);
});

test("typing hides the arc until a pause", async ({ page }) => {
  await page.goto("/");
  await editor(page).click();
  await typeText(page, "ab");
  await expect(arc(page)).toHaveCount(1);

  // hidden the moment a letter lands, and still hidden while typing goes on
  await page.evaluate(() => {
    const seen: number[] = [];
    Object.assign(window, { seen });
    new MutationObserver(() => {
      seen.push(document.querySelectorAll("[data-mirror-arc] [data-curve]").length);
    }).observe(document.querySelector("[data-mirror-arc]")!, { childList: true });
  });
  for (const letter of "cdefg") {
    await page.keyboard.type(letter);
    await page.waitForTimeout(150);
  }
  expect(await page.evaluate(() => (window as unknown as { seen: number[] }).seen)).toEqual([0]);
  await expect(arc(page)).toHaveCount(1);
});

test("the arc follows the text when it wraps again, and never takes a tap", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto("/");
  await loadExample(page);
  await moveCaret(page, 2);
  await expect(arc(page)).toHaveCount(1);
  const wide = await arc(page).getAttribute("d");

  await page.setViewportSize({ width: 320, height: 800 });
  await expect(arc(page)).not.toHaveAttribute("d", wide!);
  const drawing = page.locator("[data-mirror-arc]");
  await expect(drawing).toHaveAttribute("aria-hidden", "true");
  await expect(drawing).toHaveCSS("pointer-events", "none");
});

test("between distant lines the arc passes behind the text, clear of every letter", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await replaceAll(
    page,
    "Doc, note: I dissent. A fast never prevents a fatness. I diet on cod. Was it a car or a cat I saw? Doc, note: I dissent. A fast never prevents a fatness. I diet on cod.",
  );
  await moveCaret(page, 2);
  await expect(arc(page)).toHaveCount(1);

  // the outlines that keep it off the letters break their lines where the text does
  const heights = await page.evaluate(() => {
    const height = (element: Element) => Math.round(element.getBoundingClientRect().height);
    return [
      height(document.querySelector('[contenteditable="true"] p')!),
      ...[...document.querySelectorAll("[data-mirror-arc] [data-text]")].map(height),
    ];
  });
  expect(heights).toHaveLength(2);
  expect(heights[1]).toBe(heights[0]);

  // the only copy of itself, and painted over the arc
  await expect(page.getByText("Was it a car")).toHaveCount(1);
  expect(
    await page.evaluate(() => {
      const text = document.querySelector('[contenteditable="true"]')!;
      const layer = document.querySelector("[data-mirror-arc]")!;
      return Boolean(layer.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING);
    }),
  ).toBe(true);

  // forced colors paint a plate behind each line, which would leave half an arc
  await expect(page.locator("[data-mirror-arc]")).toBeVisible();
  await page.emulateMedia({ forcedColors: "active" });
  await expect(page.locator("[data-mirror-arc]")).toBeHidden();
});
