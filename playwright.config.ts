import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { defineConfig, devices } from "@playwright/test";

// macOS 27 TCC protects the real Firefox app-data directory, so Playwright's
// Firefox 162 exits with "Could not find profile folder" when launched as a
// bare binary. A fresh CFFIXED_USER_HOME is the documented workaround
// (microsoft/playwright#42768); Linux CI does not need it.
const firefoxHome =
  process.platform === "darwin" ? mkdtempSync(join(tmpdir(), "palindromaker-firefox-")) : undefined;
const launchEnv = Object.fromEntries(
  Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined),
);

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // the GitHub-hosted Linux runner has 4 vCPUs; the default leaves half idle
  workers: process.env.CI ? 4 : undefined,
  use: {
    baseURL: "http://localhost:5173",
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      // a touch viewport for the reader, the word-finder layout and the
      // editor's phone autofocus: the dictionary and Bluesky suites stay
      // desktop-shaped, so scoping keeps the run cheap
      name: "mobile",
      testMatch: /(reader|word-finder-mobile|editor-mobile)\.spec\.ts/,
      use: { ...devices["Pixel 7"] },
    },
    {
      // the cross-browser contract; the full suite stays on Chromium
      name: "firefox",
      testMatch: /smoke\.spec\.ts/,
      use: {
        ...devices["Desktop Firefox"],
        ...(firefoxHome
          ? {
              launchOptions: {
                env: { ...launchEnv, CFFIXED_USER_HOME: firefoxHome },
              },
            }
          : {}),
      },
    },
    {
      name: "webkit",
      testMatch: /smoke\.spec\.ts/,
      use: { ...devices["Desktop Safari"] },
    },
    {
      name: "mobile-safari",
      testMatch: /smoke\.spec\.ts/,
      use: { ...devices["iPhone 15"] },
    },
  ],
  webServer: {
    command: "pnpm dev",
    url: "http://localhost:5173",
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
