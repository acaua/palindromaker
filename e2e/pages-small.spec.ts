import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { DOCS_INDEX_KEY, previewOf } from "@/lib/documents";
import type { DocumentMeta } from "@/lib/documents";
import { PALINDROME_TAGS } from "@/lib/bluesky-tags";
import { UI_LANGUAGES } from "@/lib/i18n";
import { letterCountOf, readsBothWays } from "@/lib/letters";
import { stubEmbed, stubSearch, taggedPost } from "./bluesky-stubs";
import { expectNoHorizontalOverflow, LONG_TEXT } from "./helpers";

// The Library, Challenge and Explore pages with their longest labels on the
// narrowest phone: nothing overflows, everything can be tapped, axe passes.
test.use({ viewport: { width: 320, height: 568 } });

const AT = "2026-12-01T10:00:00.000Z";
const meta = (id: string, text: string, title: string | null = null): DocumentMeta => ({
  id,
  title,
  preview: previewOf(text),
  isPalindrome: readsBothWays(text),
  letterCount: letterCountOf(text),
  textLength: text.length,
  createdAt: AT,
  updatedAt: AT,
  starred: false,
  versionCount: 12,
  versionBytes: 0,
});
const INDEX = JSON.stringify({
  version: 1,
  documents: [
    meta("one", "was it a rat"),
    meta("two", LONG_TEXT, "A title that is long enough to need a second line on this phone"),
    meta("three", "guitar ".repeat(30)),
  ],
  lastBackupAt: AT,
});

// a link that covers its card is as tall as the card, not as its text
const smallControls = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("main :is(a, button, select, input, summary)")]
      .filter((control) => control.checkVisibility())
      .filter((control) => getComputedStyle(control, "::after").position !== "absolute")
      .filter((control) => control.getBoundingClientRect().height < 43.5)
      .map((control) => control.outerHTML),
  );

const check = async (page: Page) => {
  await expectNoHorizontalOverflow(page);
  expect(await smallControls(page)).toEqual([]);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
};

for (const lang of UI_LANGUAGES) {
  test.describe(lang, () => {
    test.beforeEach(async ({ page }) => {
      await page.addInitScript(
        ([key, index, uiLang]) => {
          localStorage.setItem(key, index);
          localStorage.setItem("palindromaker:prefs:v1", JSON.stringify({ uiLang }));
        },
        [DOCS_INDEX_KEY, INDEX, lang],
      );
    });

    test("the library fits", async ({ page }) => {
      await page.goto("/saved");
      await expect(page.getByRole("link", { name: "was it a rat", exact: true })).toBeVisible();
      await check(page);
      await page.locator("li [aria-expanded]").first().click();
      await expect(page.locator('main a[href="/d/one"][target="_blank"]')).toBeVisible();
      await check(page);
    });

    test("the challenge fits", async ({ page }) => {
      await page.goto("/daily");
      await expect(page.locator("#daily-challenge-prompt")).toBeVisible();
      await page.locator("summary").click();
      await check(page);
    });

    test("Explore fits", async ({ page }) => {
      const tag = PALINDROME_TAGS[lang][0];
      await stubEmbed(page);
      await stubSearch(page, [
        taggedPost("one", "Noon", tag),
        taggedPost("two", "Level", tag),
        taggedPost("three", LONG_TEXT, tag),
      ]);
      await page.goto("/explore");
      await expect(page.getByRole("listitem")).toHaveCount(2);
      await check(page);
      await page.locator("main [aria-expanded]").click();
      await check(page);
    });
  });
}
