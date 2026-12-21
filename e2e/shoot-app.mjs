// Screenshots the real app at mobile, tablet and desktop breakpoints.
// Run the dev server first, then: node e2e/shoot-app.mjs
import { chromium } from "./resolve-playwright.mjs";
import { mkdirSync } from "node:fs";

const breakpoints = [
  ["mobile", 390, 844],
  ["phone-small", 375, 667],
  ["tablet", 834, 1194],
  ["desktop", 1440, 900],
];

mkdirSync(new URL("../screenshots", import.meta.url), { recursive: true });
const base = process.env.BASE_URL ?? "http://localhost:5173/";
const browser = await chromium.launch();
for (const [name, width, height] of breakpoints) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  await page.goto(base, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Try an example" }).click();
  await page.waitForTimeout(300);
  await page.screenshot({
    path: new URL(`../screenshots/app-${name}.png`, import.meta.url).pathname,
  });
  // the panel with results. At xl it is already the permanent sidebar; below
  // xl open it first (a first visit starts closed).
  const finderTrigger = page.getByRole("button", { name: "Find words" });
  if (await finderTrigger.isVisible()) await finderTrigger.click();
  await page.waitForSelector("#word-finder-panel");
  await page.locator("#word-finder-panel input").fill("abac");
  await page.waitForSelector('#word-finder-panel [role="listitem"]');
  await page.locator("#word-finder-panel").scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await page.screenshot({
    path: new URL(`../screenshots/app-${name}-finder.png`, import.meta.url).pathname,
  });
  // below xl, the closed state: no panel, the column re-centers full width
  const close = page.getByRole("button", { name: "Close word finder" });
  if (await close.isVisible()) {
    await close.click();
    await page.waitForTimeout(300);
    await page.screenshot({
      path: new URL(`../screenshots/app-${name}-closed.png`, import.meta.url).pathname,
    });
  }
  await context.close();
}
await browser.close();
console.log("done");
