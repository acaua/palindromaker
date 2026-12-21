import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { editor, expectNoHorizontalOverflow } from "./helpers";

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 375, height: 720 },
]) {
  test(`the weekly challenge sits under today's prompt at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto("/daily");

    await expect(page.getByRole("link", { name: "See this week’s challenge" })).toHaveAttribute(
      "href",
      "https://bsky.app/profile/ligaagil.bsky.social",
    );
    const past = page.getByRole("link", { name: "Challenge #293" });
    await expect(past).toBeHidden();
    await page.getByText("Past challenges").click();
    await expect(past).toBeVisible();
    await expectNoHorizontalOverflow(page);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

    await page.getByRole("link", { name: "Write for this challenge" }).click();
    await expect(editor(page)).toHaveText("");
  });
}
