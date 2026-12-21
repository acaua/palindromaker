import { expect, test } from "@playwright/test";

// the header is chrome shared by both routes: its links must move between
// them and back, at desktop and through the mobile menu
test("the header navigates to About and back to the editor", async ({ page }) => {
  await page.goto("/");

  await page.getByRole("link", { name: "About" }).click();
  await expect(page.getByRole("heading", { name: "About Palindromaker" })).toBeVisible();
  await expect(page).toHaveURL(/\/about$/);

  await page.getByRole("link", { name: "Write" }).click();
  await expect(page.getByRole("textbox", { name: "Palindrome editor" })).toBeVisible();
});

test("the Discover entry groups Bluesky posts and the community archive", async ({ page }) => {
  await page.goto("/explore");
  const discover = page.getByRole("link", { name: "Discover", exact: true });
  await expect(discover).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("link", { name: "Bluesky posts" })).toHaveAttribute(
    "aria-current",
    "page",
  );

  await page.getByRole("link", { name: "Community archive" }).click();
  await expect(page).toHaveURL(/\/community$/);
  await expect(page.getByRole("heading", { name: "Community challenges" })).toBeVisible();
  await expect(discover).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("link", { name: "Community archive" })).toHaveAttribute(
    "aria-current",
    "page",
  );

  await page.getByRole("link", { name: "Bluesky posts" }).click();
  await expect(page).toHaveURL(/\/explore$/);
  await expect(page.getByRole("link", { name: "Bluesky posts" })).toHaveAttribute(
    "aria-current",
    "page",
  );
});

test("serves robots.txt as a valid plain-text file, not the app shell", async ({ request }) => {
  const response = await request.get("/robots.txt");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("text/plain");
  const body = await response.text();
  expect(body).toContain("User-agent: *");
  expect(body).toContain("Disallow: /d/");
  // a disallowed public route costs it the crawler's SEO checks
  expect(body).not.toContain("Disallow: /saved");
  expect(body).not.toContain("<html");
});

test("the skip link bypasses the header without touching a reader's hash", async ({ page }) => {
  const text = "Eva, can I stab bats in a cave?";
  const hash = `#t=${encodeURIComponent(text)}`;
  await page.goto(`/p${hash}`);
  const region = page.getByRole("region", { name: "Shared palindrome" });
  await expect(region).toContainText(text);

  // the skip control is the first focusable element in the app shell. (A
  // fresh dev page may already have focus inside main from the route-focus
  // effect, so focus it directly here instead of relying on the initial Tab.)
  const skip = page.getByRole("button", { name: "Skip to main content" });
  const firstFocusable = await page.evaluate(() => {
    const root = document.getElementById("root");
    const first = root?.querySelector<HTMLElement>(
      'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])',
    );
    return first?.textContent?.trim();
  });
  expect(firstFocusable).toBe("Skip to main content");

  await skip.focus();
  await expect(skip).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(page.locator("main")).toBeFocused();
  expect(page.url()).toContain(hash);
  await expect(region).toContainText(text);

  // the next stop is inside the page content, not back in the header
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => Boolean(document.activeElement?.closest("main")))).toBe(true);
});

test("the mobile brand link keeps a 44px touch target", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("textbox", { name: "Palindrome editor" })).toBeVisible();

  const brand = page.getByRole("link", { name: "Palindromaker" });
  await expect(brand).toBeVisible();
  const box = await brand.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
});

// a direct visit to a routed path must survive the reload — the static
// host serves the SPA for every path
test("opens /about directly", async ({ page }) => {
  await page.goto("/about");

  await expect(page.getByRole("heading", { name: "About Palindromaker" })).toBeVisible();
});

test("an unknown path renders the styled 404, not a blank app", async ({ page }) => {
  await page.goto("/definitely-not-a-page");

  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex");
  await expect(page).toHaveTitle("Page not found · Palindromaker");
});

test("the tab title follows the route and <html lang> follows the UI language", async ({
  page,
}) => {
  await page.goto("/about");

  await expect(page).toHaveTitle("About · Palindromaker");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});

test("the mobile menu navigates and closes", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 720 });
  await page.goto("/");

  const menu = page.getByRole("button", { name: "Menu" });
  await menu.click();
  await expect(menu).toHaveAttribute("aria-expanded", "true");

  // the desktop row is display:none at this width, so the panel's link is
  // the one "About" in the accessibility tree
  await page.getByRole("link", { name: "About" }).click();

  await expect(page.getByRole("heading", { name: "About Palindromaker" })).toBeVisible();
  // navigation closes the panel behind the user
  await expect(menu).toHaveAttribute("aria-expanded", "false");

  // Escape closes a re-opened menu and returns focus to the button
  await menu.click();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  await expect(menu).toBeFocused();
});
