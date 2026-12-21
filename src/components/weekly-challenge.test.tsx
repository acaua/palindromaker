import { cleanup, screen } from "@testing-library/react";
import { createRootRoute } from "@tanstack/react-router";
import { afterEach, expect, test } from "vite-plus/test";

import WeeklyChallenge from "@/components/weekly-challenge";
import { renderWithRouter } from "@/test/render-with-router";

afterEach(cleanup);

test("links to the current challenge, to a blank page and to the past ones", async () => {
  renderWithRouter({ routeTree: createRootRoute({ component: WeeklyChallenge }) });

  const current = await screen.findByRole("link", { name: "See this week’s challenge" });
  expect(current.getAttribute("href")).toBe("https://bsky.app/profile/ligaagil.bsky.social");
  expect(screen.getByRole("link", { name: "Write for this challenge" }).getAttribute("href")).toBe(
    "/",
  );

  const past = [...document.querySelectorAll("details a")];
  expect(past.map((link) => link.textContent)).toEqual(
    [293, 165, 137, 123, 87, 44, 36].map((number) => `Challenge #${number}`),
  );
  expect(past[0].getAttribute("href")).toBe(
    "https://bsky.app/profile/liamg11t.bsky.social/post/3n4b2pxrbu224",
  );
});
