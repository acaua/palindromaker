import { expect, test, type Page } from "@playwright/test";

import { SAMPLE_CONTENT } from "@/lib/sample";
import { editor, loadExample } from "./helpers";

// Visual regression for the app shell at the four breakpoints
// e2e/shoot-app.mjs screenshots by hand. Baselines are rendered inside the
// Playwright container image pinned in ci.yml (Linux fonts and subpixel
// rendering differ from a developer Mac), so the spec only runs in CI and is
// updated by dispatching the workflow with `update-snapshots: true`.
const inCiContainer = process.platform === "linux" && process.env.CI === "true";

test.skip(!inCiContainer, "visual baselines are pinned to the Playwright CI container");

test.use({ locale: "en-US", colorScheme: "light", deviceScaleFactor: 1 });

const breakpoints = [
  { name: "mobile", width: 390, height: 844 },
  { name: "phone-small", width: 375, height: 667 },
  { name: "tablet", width: 834, height: 1194 },
  { name: "desktop", width: 1440, height: 900 },
] as const;

// a focused control or a leftover hover ring is part of the state; the
// pointer itself is parked in the header padding so it cannot hover anything
const settle = async (page: Page) => {
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(0, 0);
};

for (const { name, width, height } of breakpoints) {
  test.describe(`${name} layout`, () => {
    test.use({ viewport: { width, height } });

    test("matches the committed screenshots", async ({ page }) => {
      await page.goto("/");
      const editable = editor(page);
      await loadExample(page);
      await expect(editable).toContainText(SAMPLE_CONTENT);

      await settle(page);
      await expect(page).toHaveScreenshot(`${name}-loaded.png`);

      // the finder with results: at xl it is the permanent sidebar, below xl
      // it starts closed and the trigger opens it
      const trigger = page.getByRole("button", { name: "Find words" });
      if (await trigger.isVisible()) await trigger.click();
      const panel = page.locator("#word-finder-panel");
      await expect(panel).toBeVisible();
      await panel.locator("input").fill("abac");
      await expect(panel.locator('[role="listitem"]').first()).toBeVisible();
      await panel.scrollIntoViewIfNeeded();

      await settle(page);
      await expect(page).toHaveScreenshot(`${name}-finder.png`);

      // below xl the panel closes again and the column re-centers; at xl the
      // rail never closes
      const close = page.getByRole("button", { name: "Close word finder" });
      if (await close.isVisible()) {
        await close.click();
        await expect(panel).toHaveCount(0);
        await settle(page);
        await expect(page).toHaveScreenshot(`${name}-closed.png`);
      }
    });
  });
}
