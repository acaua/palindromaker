import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { challengeForDay } from "@/lib/challenge";
import { CHALLENGES } from "@/lib/challenges";
import { dayKey } from "@/lib/local-day";
import {
  animationsDone,
  deleteNewest,
  editor,
  expectNoHorizontalOverflow,
  saved,
  typeText,
  writeFreely,
} from "./helpers";

// Pin the calendar so "today's challenge" is the same in the test and in the
// app; setFixedTime fixes Date without freezing timers (autosave, debounce).
const FIXED = new Date("2026-01-01T12:00:00");

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(FIXED);
});

const containsText: Record<string, string> = {
  "en-contains-moon": "moon noom",
  "en-contains-river": "river revir",
  "en-contains-star": "star rats",
};

// A known solution for every English prompt, so the today's-challenge test
// can complete whichever prompt the fixed date selected.
const solutions: Record<string, string> = {
  ...containsText,
  "en-starts-s": "Sator arepo tenet opera rotas",
  "en-ends-o": "Otto",
  "en-center-a": "aaa",
  "en-center-ss": "assa",
  "en-length-9-15": "Anita lava la tina",
  "en-length-15-30": "A man, a plan, a canal: panama",
  "en-complete-man": "A man, a plan, a canal: panama",
};

// A contains prompt that is not today's, so the flow is deterministic and
// exercises the practice path (no streak write).
const practice = () => {
  const todayId = challengeForDay("en", FIXED).id;
  const chosen = CHALLENGES.en.find(
    (entry) => entry.id !== todayId && entry.kind === "contains" && containsText[entry.id],
  );
  if (!chosen) throw new Error("no practice challenge available");
  return chosen;
};

const startPractice = async (page: Page) => {
  const chosen = practice();
  await page.goto(`/daily?c=${chosen.id}`);
  await expect(page.getByRole("heading", { name: "Challenge", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Start writing" }).click();
  await expect(page).toHaveURL(new RegExp(`/d/.+\\?challenge=${chosen.id}`));
  await expect(page.getByText("Practice challenge")).toBeVisible();
  return chosen;
};

test("the daily page shows today's prompt without a zero streak badge", async ({ page }) => {
  await page.goto("/daily");

  await expect(page).toHaveTitle("Daily challenge · Palindromaker");
  await expect(page.getByRole("heading", { name: "Challenge", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Challenge", exact: true })).toBeVisible();
  await expect(page.getByText("Practice challenge")).toHaveCount(0);
  await expect(page.getByText(challengeForDay("en", FIXED).title)).toBeVisible();
  // a fresh streak is an invitation, not a discouraging "Streak: 0" pill
  await expect(page.getByText("Streak: 0")).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Challenge language" })).toHaveValue("en");
  await expect(page.getByRole("button", { name: "Start writing" })).toBeVisible();
});

test("the header links to the daily challenge", async ({ page }) => {
  await page.goto("/about");
  await page.getByRole("link", { name: "Challenge", exact: true }).click();

  await expect(page).toHaveURL(/\/daily$/);
  await expect(page.getByRole("heading", { name: "Challenge", exact: true })).toBeVisible();
});

test("a practice challenge completes in the editor without touching the streak", async ({
  page,
}) => {
  const chosen = await startPractice(page);
  await expect(page.getByRole("link", { name: "Write", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );

  await writeFreely(page);
  await editor(page).click();
  await typeText(page, containsText[chosen.id]);

  await expect(page.getByText("Practice complete — nice work.")).toBeVisible();
  await expect(page.getByText("Palindrome", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("palindromaker:challenge:v1"))).toBeNull();
});

test("today's challenge completes, records the streak and returns as completed", async ({
  page,
}) => {
  const today = challengeForDay("en", FIXED);
  const solution = solutions[today.id];
  expect(solution).toBeDefined();

  await page.goto(`/daily?c=${today.id}`);
  await expect(page.getByRole("heading", { name: today.title })).toBeVisible();
  await expect(page.getByText("Practice challenge")).toHaveCount(0);
  await page.getByRole("button", { name: "Start writing" }).click();
  await expect(page).toHaveURL(new RegExp(`/d/.+\\?challenge=${today.id}`));
  await expect(page.getByText("Today’s challenge")).toBeVisible();

  const seed = today.kind === "complete" ? today.seed : "";
  await writeFreely(page);
  await editor(page).click();
  await page.keyboard.press("End");
  await typeText(page, seed ? solution.slice(seed.length) : solution);

  await expect(page.getByText("Challenge complete — streak 1")).toBeVisible();
  // the footer's Share is the only one
  await page.getByRole("button", { name: "Share", exact: true }).click();
  await expect(page.getByRole("button", { name: "Copy link" })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.goto("/daily");
  await expect(page.getByText("Completed today", { exact: true })).toBeVisible();
  await expect(page.getByText("Streak: 1")).toBeVisible();
  await expect(page.getByRole("button", { name: "Write it again" })).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  const stored = (await page.evaluate(() =>
    JSON.parse(localStorage.getItem("palindromaker:challenge:v1") ?? "{}"),
  )) as { days?: string[]; completed?: { day?: string; id?: string } };
  expect(stored.days).toContain(dayKey(FIXED));
  expect(stored.completed).toEqual({ day: dayKey(FIXED), id: today.id });

  // another language's prompt is practice: the day is already earned
  await page.getByRole("combobox", { name: "Challenge language" }).selectOption("pt-br");
  await expect(page.getByText("Practice challenge")).toBeVisible();
  await expect(page.getByText("Today’s streak counted")).toBeVisible();
  await expect(
    page.getByText("Today already counts toward your streak. This prompt is practice."),
  ).toBeVisible();
  await expect(page.getByText(challengeForDay("pt-br", FIXED).title)).toBeVisible();
  await expect(page.getByRole("button", { name: "Start writing" })).toBeVisible();
  await expect(page.getByText("Completed today", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Write it again" })).toHaveCount(0);
  await expect(page.getByText("Streak: 1")).toBeVisible();

  // starting it opens the editor as practice, not as another chance to score
  await page.getByRole("button", { name: "Start writing" }).click();
  await expect(page).toHaveURL(/\/d\/.+\?challenge=/);
  await expect(page.getByText("Practice challenge")).toBeVisible();
});

test("a started challenge can be continued from the daily page", async ({ page }) => {
  const chosen = practice();
  await page.goto(`/daily?c=${chosen.id}`);
  await page.getByRole("button", { name: "Start writing" }).click();
  await expect(page).toHaveURL(new RegExp(`/d/.+\\?challenge=${chosen.id}`));
  const documentPath = new URL(page.url()).pathname;

  await page.goto(`/daily?c=${chosen.id}`);
  const continueButton = page.getByRole("button", { name: "Continue writing" });
  await expect(continueButton).toBeVisible();
  await continueButton.click();

  await expect(page).toHaveURL(new RegExp(`${documentPath}\\?challenge=${chosen.id}$`));
  await expect(editor(page)).toBeVisible();
});

test("a deleted challenge draft falls back to Start writing", async ({ page }) => {
  const chosen = practice();
  await page.goto(`/daily?c=${chosen.id}`);
  await page.getByRole("button", { name: "Start writing" }).click();
  await expect(editor(page)).toBeVisible();
  await writeFreely(page);
  await editor(page).click();
  await typeText(page, containsText[chosen.id]);
  await saved(page, containsText[chosen.id]);

  await page.goto("/saved");
  await deleteNewest(page);
  await expect(page.getByText("Deleted.")).toBeVisible();

  await page.goto(`/daily?c=${chosen.id}`);
  await expect(page.getByRole("button", { name: "Start writing" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue writing" })).toHaveCount(0);
});

test("a stored editable challenge draft deleted in another window stops offering Continue", async ({
  page,
  context,
}) => {
  const chosen = practice();
  await page.goto(`/daily?c=${chosen.id}`);
  await page.getByRole("button", { name: "Start writing" }).click();
  await expect(editor(page)).toBeVisible();
  await writeFreely(page);
  await editor(page).click();
  await typeText(page, containsText[chosen.id]);
  await saved(page, containsText[chosen.id]);

  // a second window deletes the now-indexed document
  const other = await context.newPage();
  await other.goto("/saved");
  await deleteNewest(other);
  // the draft is live in the first window, so the library asks first
  await other.getByRole("button", { name: "Delete anyway" }).click();
  await expect(other.getByText("Deleted.")).toBeVisible();
  await other.close();

  await page.goto(`/daily?c=${chosen.id}`);
  await expect(page.getByRole("button", { name: "Start writing" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue writing" })).toHaveCount(0);
});

test("the daily page and the challenge banner pass the accessibility audit", async ({ page }) => {
  await page.goto("/daily");
  await expect(page.getByRole("heading", { name: "Challenge", exact: true })).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await page.goto(`/daily?c=${practice().id}`);
  await expect(page.getByRole("link", { name: "Back to today’s challenge" })).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  const chosen = await startPractice(page);
  await expect(page.getByText("Practice challenge")).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await writeFreely(page);
  await editor(page).click();
  await typeText(page, containsText[chosen.id]);
  await expect(page.getByRole("button", { name: "Share", exact: true })).toBeEnabled();
  await animationsDone(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test("the daily page fits a phone without horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 720 });
  await page.goto("/daily");
  await expect(page.getByRole("heading", { name: "Challenge", exact: true })).toBeVisible();

  await expectNoHorizontalOverflow(page);
});

test("the challenge banner fits a phone without horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 720 });
  const chosen = await startPractice(page);

  await expectNoHorizontalOverflow(page);

  await writeFreely(page);
  await editor(page).click();
  await typeText(page, containsText[chosen.id]);
  await page.getByRole("button", { name: "Share", exact: true }).click();
  const box = await page.getByRole("button", { name: "Copy link" }).boundingBox();
  expect(box?.x).toBeGreaterThanOrEqual(0);
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(390);
  await expectNoHorizontalOverflow(page);
});
