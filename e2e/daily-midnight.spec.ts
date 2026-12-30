import { expect, test } from "@playwright/test";

import { challengeForDay } from "@/lib/challenge";

// 23:58 leaves enough room for the page to settle before the local midnight
// timeout (00:00:01) fires; fastForward then crosses it deterministically.
const LATE = new Date(2026, 11, 13, 23, 58);
const DAY = new Date(2026, 11, 13, 12);
const NEXT_DAY = new Date(2026, 11, 14, 12);
const THREE_MINUTES = 3 * 60_000;

test("the daily page rolls over at local midnight without a reload", async ({ page }) => {
  const before = challengeForDay("en", DAY);
  const after = challengeForDay("en", NEXT_DAY);
  expect(before.title).not.toBe(after.title);

  await page.clock.install({ time: LATE });
  await page.goto("/daily");

  await expect(page.getByText(before.title)).toBeVisible();

  await page.clock.fastForward(THREE_MINUTES);

  await expect(page.getByText(after.title)).toBeVisible();
  await expect(page.getByText(before.title)).toHaveCount(0);
});

test("an open challenge becomes practice after midnight", async ({ page }) => {
  const today = challengeForDay("en", DAY);

  await page.clock.install({ time: LATE });
  await page.goto(`/daily?c=${today.id}`);
  await expect(page.getByRole("heading", { name: today.title })).toBeVisible();
  await expect(page.getByText("Practice challenge")).toHaveCount(0);

  await page.getByRole("button", { name: "Start writing" }).click();
  await expect(page).toHaveURL(/\/d\/.+\?challenge=/);
  await expect(page.getByText("Today’s challenge")).toBeVisible();

  await page.clock.fastForward(THREE_MINUTES);

  // yesterday's prompt no longer counts toward today's streak
  await expect(page.getByText("Practice challenge")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("palindromaker:challenge:v1"))).toBeNull();
});
