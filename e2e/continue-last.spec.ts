import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { editor, expectNoHorizontalOverflow, replaceAll, saved, typeText } from "./helpers";

const DRAFT = "a very long unfinished draft that has to be cut short on a phone";

test("a blank new palindrome leads back to the document edited last", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 720 });
  const offer = page.getByRole("button", { name: /^Continue “/ });

  // a first visit has nothing to go back to
  await page.goto("/");
  await expect(editor(page)).toBeVisible();
  await expect(offer).toHaveCount(0);
  await replaceAll(page, DRAFT);
  await saved(page, DRAFT);
  const draftPath = new URL(page.url()).pathname;

  await page.goto("/");
  await expect(offer).toHaveText(`Continue “${DRAFT}”`);
  await expectNoHorizontalOverflow(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await offer.click();
  await expect(page).toHaveURL(new RegExp(`${draftPath}$`));
  await expect(editor(page)).toHaveText(DRAFT);
  await expect(offer).toHaveCount(0);
});

test("writing something new takes the offer away without moving the card", async ({ page }) => {
  const offer = page.getByRole("button", { name: /^Continue “/ });
  await page.goto("/");
  await expect(editor(page)).toBeVisible();
  await editor(page).click();
  await page.keyboard.press("End");
  await typeText(page, " more");
  await saved(page, "more");

  await page.goto("/");
  await expect(offer).toBeVisible();
  const before = await editor(page).boundingBox();
  await editor(page).click();
  await typeText(page, "x");
  await expect(offer).toHaveCount(0);
  expect((await editor(page).boundingBox())?.y).toBe(before?.y);
});
