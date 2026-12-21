import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import {
  chooseMore,
  editor,
  loadExample,
  replaceAll,
  saved,
  typeText,
  writeFreely,
} from "./helpers";
import { mirrorWord } from "@/lib/mirror-word";
import { SAMPLE_CONTENT, SAMPLE_CONTENT_PT } from "@/lib/sample";

// the status line is plain text now: role + color class, scoped apart from
// the legend swatches and result-row markers that share the color
const greenStatus = (page: Page) => page.locator('span[role="status"].text-green-700');
const lettersLeft = (page: Page) => page.locator("[data-letters-left]");

// At xl the finder is the permanent sidebar; below it the trigger is the way in.
const finderTrigger = (page: Page) => page.getByRole("button", { name: "Find words" });
const openFinder = async (page: Page) => {
  // the document session mounts asynchronously; wait for the editor before
  // asking whether the sidebar is already there
  await expect(editor(page)).toBeVisible();
  const panel = page.locator("#word-finder-panel");
  if (await panel.isVisible()) return;
  await finderTrigger(page).click();
  await expect(panel).toBeVisible();
};

// decoration spans live inside the editor; scoping keeps them apart from
// the legend, whose swatches reuse the same classes
const decoration = (page: Page, className: string) => editor(page).locator(`span.${className}`);

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("loads blank and focused, and the example is a green palindrome", async ({ page }) => {
  const editable = editor(page);

  await expect(editable).toHaveText("");
  await expect(editable).toBeFocused();
  await loadExample(page);
  await expect(editable).toHaveText(SAMPLE_CONTENT);
  await expect(page.getByRole("textbox", { name: "Palindrome editor" })).toBeVisible();
  await expect(editable).toHaveAttribute("aria-multiline", "true");
  // a palindrome is misspelled by definition; squiggles would underline
  // the whole document
  await expect(editable).toHaveAttribute("spellcheck", "false");
  await expect(greenStatus(page)).toContainText("Palindrome");
  await expect(greenStatus(page)).toHaveAttribute("role", "status");
  await expect(greenStatus(page)).toHaveAttribute("aria-live", "polite");
  await expect(lettersLeft(page)).toHaveCount(0);
});

test("has no automatically detectable accessibility violations", async ({ page }) => {
  // the always-on sidebar is part of the first editor view
  await expect(editor(page)).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await openFinder(page);
  await page.locator('select[aria-label="dictionary language"]').selectOption("pt-br");
  await page.locator('input[aria-label="search words"]').fill("abac");
  await expect(page.locator('[aria-label="results"] [role="listitem"]').first()).toBeVisible();

  const results = await new AxeBuilder({ page }).analyze();

  expect(results.violations).toEqual([]);
});

test("shows a legend explaining the highlights", async ({ page }) => {
  await openFinder(page);
  const legend = page.locator('footer[aria-label="editor legend"]');

  // a blank page has nothing to explain
  await expect(legend).toHaveText("");

  await replaceAll(page, "abca");
  await expect(legend).toContainText("still to match");
  await expect(legend).not.toContainText("mirror of your cursor");
  await page.keyboard.press("ArrowLeft");
  await expect(legend).toContainText("mirror of your cursor");

  await replaceAll(page, "abba");
  await expect(legend).toContainText("center of the palindrome");
  await expect(legend).not.toContainText("still to match");

  const finderLegend = page.locator('footer[aria-label="word finder legend"]');
  for (const label of ["its mirror is also a word", "the word is a palindrome"]) {
    await expect(finderLegend).toContainText(label);
  }
});

test("counts the letters left in an unfinished text", async ({ page }) => {
  await replaceAll(page, "hello world");

  await expect(lettersLeft(page)).toHaveText("5 letters left to match");
  await expect(greenStatus(page)).toHaveCount(0);
  // nothing pairs up here, so there is no center: the gap highlight still
  // has to show what breaks the palindrome
  await expect(decoration(page, "bg-amber-100")).toBeVisible();
  await expect(decoration(page, "bg-blue-200")).toHaveCount(0);
});

test("highlights the center characters of a palindrome", async ({ page }) => {
  await replaceAll(page, "A b, b a");

  await expect(greenStatus(page)).toBeVisible();
  await expect(decoration(page, "bg-blue-200")).toHaveCount(2);
  await expect(decoration(page, "bg-amber-100")).toHaveCount(0);
});

test("shows the gap highlight when text is not a palindrome", async ({ page }) => {
  await replaceAll(page, "abc a");

  await expect(lettersLeft(page)).toBeVisible();
  await expect(decoration(page, "bg-amber-100")).toBeVisible();
});

test("highlights the mirrored character of the caret position", async ({ page }) => {
  await replaceAll(page, "A b, b a");
  // Move from the end to the first "b". Unlike Home, ArrowLeft does not
  // become a page-scrolling command when the responsive workspace is taller
  // than the viewport.
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press("ArrowLeft");
  }

  // caret is on the first "b" (index 2), mirrored by the "b" at index 5
  await expect(decoration(page, "bg-purple-200")).toBeVisible();
  await expect(decoration(page, "bg-purple-400")).toBeVisible();
});

test("handles multiple paragraphs without crashing", async ({ page }) => {
  await writeFreely(page);
  await typeText(page, "ab");
  await page.keyboard.press("Enter");
  await typeText(page, "ba");

  // "ab\nba" is a palindrome once the newline is skipped
  await expect(greenStatus(page)).toBeVisible();

  // decorations for the selected mirrored character must not crash
  await page.keyboard.press("Home");
  await expect(greenStatus(page)).toBeVisible();
});

test("mirror editing duplicates and removes mirrored characters", async ({ page }) => {
  // the mode switch, not the word "mirror" inside result rows
  const mirrorToggle = page.getByRole("button", { name: "Mirror as I type" });
  // mirroring is how a first visit starts
  await expect(mirrorToggle).toHaveAttribute("aria-pressed", "true");

  await typeText(page, "abc");

  // the first char becomes the center, every next keystroke is duplicated
  await expect(editor(page)).toContainText("cbabc");
  await expect(greenStatus(page)).toBeVisible();

  // backspace removes the mirrored pair
  await page.keyboard.press("Backspace");
  await expect(editor(page)).toContainText("bab");
  await expect(greenStatus(page)).toBeVisible();

  // writing freely stops the duplication
  await writeFreely(page);
  await typeText(page, "x");
  await expect(editor(page)).toContainText("babx");
  await expect(mirrorToggle).toHaveAttribute("aria-pressed", "false");
});

test("persists editor content across reloads", async ({ page }) => {
  await replaceAll(page, "racecar");
  await expect(greenStatus(page)).toBeVisible();

  // the pending debounced save is flushed on unload
  await page.reload();

  await expect(editor(page)).toContainText("racecar");
});

test("persists the writing mode, the panel, and the language across reloads", async ({ page }) => {
  // the panel state only exists below xl; at xl the finder is always on
  await page.setViewportSize({ width: 1024, height: 900 });
  // the mode switch, not the word "mirror" inside result rows
  const mirrorToggle = page.getByRole("button", { name: "Mirror as I type" });
  await writeFreely(page);

  // opening is remembered across reloads
  await openFinder(page);
  await page.locator('select[aria-label="dictionary language"]').selectOption("pt-br");

  await page.reload();

  await expect(mirrorToggle).toHaveAttribute("aria-pressed", "false");
  await expect(finderTrigger(page)).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator('select[aria-label="dictionary language"]')).toHaveValue("pt-br");

  // closing the panel is remembered too
  await finderTrigger(page).click();
  await expect(page.getByLabel("word finder")).toHaveCount(0);

  await page.reload();
  await expect(finderTrigger(page)).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByLabel("word finder")).toHaveCount(0);

  // and so is reopening it
  await finderTrigger(page).click();
  await expect(finderTrigger(page)).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator('select[aria-label="dictionary language"]')).toHaveValue("pt-br");
});

test("the panel's ✕ closes it, returns focus to the trigger, and reopening focuses the search", async ({
  page,
}) => {
  // at xl the finder is permanent and has no close control
  await page.setViewportSize({ width: 1024, height: 900 });
  await openFinder(page);
  await page.getByRole("button", { name: "Close word finder" }).click();

  await expect(page.getByLabel("word finder")).toHaveCount(0);
  await expect(finderTrigger(page)).toHaveAttribute("aria-expanded", "false");
  // the ✕ vanished under the pointer, so focus must not be lost
  await expect(finderTrigger(page)).toBeFocused();

  await finderTrigger(page).click();
  await expect(page.locator('select[aria-label="dictionary language"]')).toBeVisible();
  // a fine pointer lands in the search, ready to type
  await expect(page.locator('input[aria-label="search words"]')).toBeFocused();
});

test.describe("two tabs", () => {
  const openTab = async (context: BrowserContext) => {
    const page = await context.newPage();
    await page.goto("/");
    await expect(editor(page)).toBeVisible();
    return page;
  };

  test("each tab at / gets its own palindrome and they stay independent", async ({
    context,
    page,
  }) => {
    await expect(editor(page)).toBeVisible();
    const second = await openTab(context);
    expect(second.url()).not.toBe(page.url());

    await replaceAll(page, "racecar");
    await saved(page, "racecar");
    await replaceAll(second, "level");
    await saved(second, "level");

    await expect(editor(page)).toContainText("racecar");
    await expect(editor(second)).toContainText("level");
    // different documents never coordinate: no card, no notice
    await expect(page.getByRole("heading", { name: /open in another tab/ })).toHaveCount(0);
    await expect(second.getByRole("heading", { name: /open in another tab/ })).toHaveCount(0);
    await second.close();
  });

  test("a second tab opening the live document sees the open-elsewhere card", async ({
    context,
    page,
  }) => {
    await expect(editor(page)).toBeVisible();
    await replaceAll(page, "racecar");
    await saved(page, "racecar");
    const liveUrl = page.url();

    const second = await context.newPage();
    await second.goto(liveUrl);

    await expect(
      second.getByRole("heading", { name: "This palindrome is open in another tab" }),
    ).toBeVisible();
    await expect(editor(second)).toHaveCount(0);
    expect((await new AxeBuilder({ page: second }).analyze()).violations).toEqual([]);

    await second.getByRole("button", { name: "Open a copy" }).click();
    await expect(editor(second)).toContainText("racecar");
    expect(second.url()).not.toBe(liveUrl);

    // the original tab is untouched and keeps its own document
    await expect(editor(page)).toContainText("racecar");
    await replaceAll(page, "noon");
    await saved(page, "noon");
    await expect(editor(page)).toContainText("noon");
    await expect(editor(second)).toContainText("racecar");
    await second.close();
  });

  test("losing a save race forks the losing tab into a copy with the notice", async ({
    context,
    page,
  }) => {
    await expect(editor(page)).toBeVisible();
    await replaceAll(page, "racecar");
    await saved(page, "racecar");
    const liveUrl = page.url();

    const second = await context.newPage();
    await second.goto(liveUrl);
    await second.getByRole("button", { name: "Edit here anyway" }).click();
    await expect(editor(second)).toBeVisible();

    // the original tab saves first
    await replaceAll(page, "level");
    await saved(page, "level");

    // the second tab's save loses the revision race and forks into a copy
    await replaceAll(second, "noon");
    await expect(second.getByText(/changed in another tab/)).toBeVisible();
    expect(second.url()).not.toBe(liveUrl);
    await expect(editor(second)).toContainText("noon");
    await expect(editor(page)).toContainText("level");
    await second.close();
  });

  test("reloading the live tab reopens its own document, not the card", async ({ page }) => {
    await expect(editor(page)).toBeVisible();
    await replaceAll(page, "racecar");
    await saved(page, "racecar");

    await page.reload();

    await expect(editor(page)).toContainText("racecar");
    await expect(page.getByRole("heading", { name: /open in another tab/ })).toHaveCount(0);
  });
});

test("undo and redo work from the card", async ({ page }) => {
  await page.goto("/");
  await replaceAll(page, "level");

  const undo = page.getByRole("button", { name: "Undo" });
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect(editor(page)).not.toContainText("level");

  await chooseMore(page, "Redo");
  await expect(editor(page)).toContainText("level");
});

test("the header links keep the editor and its undo history", async ({ page }) => {
  await page.goto("/");
  await replaceAll(page, "level");

  const undo = page.getByRole("button", { name: "Undo" });

  // both the brand and the Editor entry point at the document already open,
  // so the editor is not unmounted and its history survives
  await page.getByRole("link", { name: "Palindromaker" }).first().click();
  await expect(editor(page)).toContainText("level");
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect(editor(page)).not.toContainText("level");

  await page.getByRole("link", { name: "Write" }).click();
  await chooseMore(page, "Redo");
  await expect(editor(page)).toContainText("level");
});

test("the brand opens the Library from a missing document", async ({ page }) => {
  await page.goto("/d/this-document-does-not-exist");
  await expect(page.getByRole("heading", { name: "Document not found" })).toBeVisible();

  const brand = page.getByRole("link", { name: "Palindromaker" }).first();
  await expect(brand).toHaveAttribute("href", "/saved");
  await brand.click();

  await expect(page).toHaveURL(/\/saved$/);
  await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
});

test("the footer stays tappable on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto("/");
  await expect(editor(page)).toBeVisible();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);

  // every control keeps the 44px touch target on a phone
  for (const name of ["Undo", "More", "Share", "Find words", "Mirror as I type"]) {
    const box = await page.getByRole("button", { name, exact: true }).boundingBox();
    expect(box?.height ?? 0, name).toBeGreaterThanOrEqual(44);
    expect(box?.width ?? 0, name).toBeGreaterThanOrEqual(44);
  }
  const more = page.getByRole("button", { name: "More", exact: true });
  await more.click();
  for (const name of ["Redo", "Add to favorites", "History"]) {
    const box = await page.getByRole("button", { name, exact: true }).boundingBox();
    expect(box?.height ?? 0, name).toBeGreaterThanOrEqual(44);
  }
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(more).toBeFocused();

  // the status changes length with every letter; the controls must not move
  const box = async (name: string) => page.getByRole("button", { name, exact: true }).boundingBox();
  const names = ["Undo", "More", "Share", "Find words"];
  const offsets = async () => {
    const card = await editor(page).boundingBox();
    const boxes = await Promise.all(names.map(box));
    return boxes.map((each) => Math.round((each?.y ?? 0) - (card?.y ?? 0)));
  };
  const blank = await offsets();
  await replaceAll(page, "never odd or");
  await expect(lettersLeft(page)).toHaveText("4 letters left to match");
  expect(await offsets()).toEqual(blank);
  // two rows: the status with undo and More, then find words and share
  expect(blank[0]).toBe(blank[1]);
  expect(blank[2]).toBe(blank[3]);
});

test("keeps working when the browser blocks site storage", async ({ page }) => {
  // Chrome and Safari throw on access (not just on read) when storage is
  // blocked, e.g. in an iframe or with cookies disabled
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get() {
        throw new Error("SecurityError: storage is blocked");
      },
    });
  });

  await page.reload();

  await expect(editor(page)).toHaveText("");
  // the strip says nothing is being saved, and offers the escape hatch
  await expect(page.getByRole("alert")).toContainText("blocks site storage");
  await expect(page.getByRole("button", { name: "Copy my text" })).toBeVisible();

  // a title cannot be written without storage, but the typed value must stay
  const title = page.getByLabel("Document title");
  await title.fill("Still here");
  await title.press("Enter");
  await expect(title).toHaveValue("Still here");

  // editing still works, it just is not remembered
  await replaceAll(page, "hello world");
  await expect(lettersLeft(page)).toBeVisible();

  // the mode switch, not the word "mirror" inside result rows
  const mirrorToggle = page.getByRole("button", { name: "Mirror as I type" });
  await mirrorToggle.click();
  await expect(mirrorToggle).toHaveAttribute("aria-pressed", "true");
});

test("word finder searches the pt-br dictionary and shows mirrors", async ({ page }) => {
  await openFinder(page);
  const searchInput = page.locator('input[aria-label="search words"]');
  const language = page.locator('select[aria-label="dictionary language"]');
  await language.selectOption("pt-br");
  await expect(searchInput).toBeVisible();

  // "abacate" is the first word starting with "abac"; its mirror differs
  await searchInput.fill("abac");
  const results = page.locator('[aria-label="results"] [role="listitem"]');
  await expect(results.first()).toContainText("abacate");

  const word = (await results.first().locator("span").first().textContent()) ?? "";
  await expect(results.first().locator("span").last()).toHaveText(mirrorWord(word));

  await page.locator('button:has-text("ends with")').click();
  await searchInput.fill("ate");
  await expect(results.first()).toContainText("abacate");

  // switching the language reloads the dictionary and re-runs the search
  await expect(language).toHaveValue("pt-br");
  await language.selectOption("en");
  await searchInput.fill("hello");
  await expect(results.first()).toContainText("hello");
  await expect(results.first().locator("span").last()).toHaveText("olleh");
});

test("loading a dictionary does not block the page", async ({ page }) => {
  await openFinder(page);
  // the largest dictionary is 7 MB / 637k words: normalizing and
  // deduplicating it used to block the main thread for ~250ms
  await page.evaluate(() => {
    const durations: number[] = [];
    (window as unknown as { longTasks: number[] }).longTasks = durations;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) durations.push(entry.duration);
    }).observe({ entryTypes: ["longtask"] });
  });

  await page.locator('select[aria-label="dictionary language"]').selectOption("es");
  await page.locator('input[aria-label="search words"]').fill("casa");
  await expect(page.locator('[aria-label="results"] [role="listitem"]').first()).toContainText(
    "casa",
  );

  const longTasks = await page.evaluate(
    () => (window as unknown as { longTasks: number[] }).longTasks,
  );
  // slices are ~10ms of work here; the ceiling leaves room for a slow CI
  // machine while still catching a return to one big blocking build
  expect(Math.max(0, ...longTasks)).toBeLessThan(150);
});

test("word finder recovers from a failed dictionary load", async ({ page }) => {
  await openFinder(page);
  const searchInput = page.locator('input[aria-label="search words"]');
  const results = page.locator('[aria-label="results"] [role="listitem"]');
  await page.locator('select[aria-label="dictionary language"]').selectOption("pt-br");
  await searchInput.fill("abac");
  await expect(results.first()).toContainText("abacate");

  // the next language fails to load
  let failing = true;
  await page.route("**/dictionary/en.txt", (route) => (failing ? route.abort() : route.continue()));
  await page.locator('select[aria-label="dictionary language"]').selectOption("en");

  await expect(page.getByText("failed to load dictionary")).toBeVisible();

  // the previous language's words must not linger under the error: search
  // again and give the debounce time to produce them before checking
  await searchInput.fill("abacat");
  await page.waitForTimeout(400);
  await expect(results).toHaveCount(0);

  failing = false;
  await page.getByRole("button", { name: "Retry" }).click();

  await expect(page.getByText("failed to load dictionary")).toHaveCount(0);
  await searchInput.fill("hello");
  await expect(results.first()).toContainText("hello");
});

test("word finder marks mirror pairs and palindromes", async ({ page }) => {
  await openFinder(page);
  const searchInput = page.locator('input[aria-label="search words"]');
  const results = page.locator('[aria-label="results"] [role="listitem"]');
  await page.locator('select[aria-label="dictionary language"]').selectOption("pt-br");

  // "amor" mirrors to "roma", which is also a dictionary word
  await searchInput.fill("amor");
  await expect(results.first()).toContainText("amor");
  await expect(results.first().locator("span.text-purple-700")).toBeVisible();

  // "radar" is itself a palindrome
  await searchInput.fill("radar");
  await expect(results.first()).toContainText("radar");
  await expect(results.first().locator("span.text-green-700")).toBeVisible();

  // "abacate" mirrors to "etacaba", not a word: no markers
  await searchInput.fill("abac");
  await expect(results.first()).toContainText("abacate");
  await expect(results.first().locator("span.text-purple-700")).toHaveCount(0);
  await expect(results.first().locator("span.text-green-700")).toHaveCount(0);
});

test("clicking a result inserts the word, and its mirror opposite", async ({ page }) => {
  await openFinder(page);
  // the mode switch, not the word "mirror" inside result rows
  const mirrorToggle = page.getByRole("button", { name: "Mirror as I type" });
  await expect(mirrorToggle).toHaveAttribute("aria-pressed", "true");

  const searchInput = page.locator('input[aria-label="search words"]');
  const results = page.locator('[aria-label="results"] [role="listitem"]');
  await page.locator('select[aria-label="dictionary language"]').selectOption("pt-br");
  await searchInput.fill("amor");
  await expect(results.first()).toContainText("amor");

  // whichever word tops the list: the row inserts what it displays
  const word = (await results.first().locator("span").first().textContent()) ?? "";
  await results.first().locator("button").click();

  await expect(editor(page)).toHaveText(`${word} ${mirrorWord(word)}`);
  await expect(greenStatus(page)).toBeVisible();

  // the caret was left between the word and its mirror, and the editor
  // takes the focus back, so typing goes on mirroring from there
  await expect(editor(page)).toBeFocused();
  await typeText(page, "x");
  await expect(editor(page)).toHaveText(`${word}x x${mirrorWord(word)}`);
  await expect(greenStatus(page)).toBeVisible();

  // writing freely, a click inserts at the caret alone
  await writeFreely(page);
  await searchInput.fill("casa");
  await expect(results.first()).toContainText("casa");
  const second = (await results.first().locator("span").first().textContent()) ?? "";
  await results.first().locator("button").click();

  await expect(editor(page)).toHaveText(`${word}x ${second} x${mirrorWord(word)}`);
  await expect(lettersLeft(page)).toBeVisible();
});

test("word finder virtualizes broad result sets", async ({ page }) => {
  await openFinder(page);
  const searchInput = page.locator('input[aria-label="search words"]');
  await page.locator('select[aria-label="dictionary language"]').selectOption("pt-br");
  // ~37k words start with "a" in the pt-br dictionary
  await searchInput.fill("a");

  const scroller = page.locator('div[aria-label="results"]');
  const rows = page.locator('[aria-label="results"] [role="listitem"]');
  await expect(rows.first()).toContainText("a");
  await expect(rows.first()).toHaveAttribute("aria-posinset", "1");
  await expect(rows.first()).toHaveAttribute("aria-setsize", /^\d+$/);

  // the full list is virtualized: only a small window of rows exists
  expect(await rows.count()).toBeLessThan(100);
  const scrollHeight = await scroller.evaluate((element) => element.scrollHeight);
  expect(scrollHeight).toBeGreaterThan(1_000_000);

  // scrolling to the bottom swaps the rendered window, never grows it
  const firstRowBefore = await rows.first().locator("span").first().textContent();
  await scroller.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  await expect(rows.first().locator("span").first()).not.toHaveText(firstRowBefore!);
  expect(await rows.count()).toBeLessThan(100);
});

// the suite runs with Playwright's default en-US locale everywhere else
test.describe("pt-BR browser locale", () => {
  test.use({ locale: "pt-BR" });

  test("detects the browser language: pt UI, pt example, pt document lang", async ({ page }) => {
    await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
    await expect(page.getByRole("textbox", { name: "Editor de palíndromos" })).toBeVisible();
    await page.getByRole("button", { name: "Ver um exemplo" }).click();
    await expect(editor(page)).toContainText(SAMPLE_CONTENT_PT);
    await expect(greenStatus(page)).toContainText("Palíndromo");
    await page.getByRole("button", { name: "Menu" }).click();
    // exact: the finder's "idioma do dicionário" select must not match too
    await expect(
      page.getByRole("combobox", { name: "Idioma da interface", exact: true }),
    ).toHaveValue("pt");
  });
});

test("the header switch changes the language and remembers it", async ({ page }) => {
  const html = page.locator("html");
  // exact: the finder's "dictionary language" select must not match too
  const uiLanguage = page.getByRole("combobox", {
    name: "Interface language",
    exact: true,
  });
  await expect(html).toHaveAttribute("lang", "en");

  await loadExample(page);
  await page.getByRole("button", { name: "Menu" }).click();
  await uiLanguage.selectOption("pt");

  await expect(html).toHaveAttribute("lang", "pt-BR");
  await expect(greenStatus(page)).toContainText("Palíndromo");

  // the choice survives a reload, like the mirror-editing toggle
  await page.reload();
  await expect(html).toHaveAttribute("lang", "pt-BR");

  // the accessible name follows the language, so re-locate in pt
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("combobox", { name: "Idioma da interface", exact: true }).selectOption("en");
  await expect(html).toHaveAttribute("lang", "en");
});
