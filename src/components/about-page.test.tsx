import { screen } from "@testing-library/react";
import { createRootRoute, createRoute, Outlet } from "@tanstack/react-router";
import { afterEach, describe, expect, test } from "vite-plus/test";

import AboutPage from "@/components/about-page";
import { messages, setUiLanguage } from "@/lib/i18n";
import type { UiLanguage } from "@/lib/i18n";
import { CENTER_BACKGROUND } from "@/lib/letter-palette";
import { sampleContent } from "@/lib/sample";
import { textHash } from "@/lib/share-link";
import { renderWithRouter } from "@/test/render-with-router";

// the page in a router: its three routes have to exist or TanStack cannot
// build the link hrefs. Awaits the heading because the router resolves its
// initial location asynchronously and its first paint is empty.
const renderAbout = async (lang: UiLanguage = "en") => {
  const rootRoute = createRootRoute({ component: () => <Outlet /> });
  const aboutRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/about",
    component: AboutPage,
  });
  const stubRoute = (path: "/" | "/explore" | "/p") =>
    createRoute({ getParentRoute: () => rootRoute, path, component: () => null });

  renderWithRouter({
    routeTree: rootRoute.addChildren([
      stubRoute("/"),
      stubRoute("/explore"),
      stubRoute("/p"),
      aboutRoute,
    ]),
    initialEntry: "/about",
  });
  await screen.findByRole("heading", { name: messages[lang]["about.title"] });
};

// the sample's letters are one span each, so its accessible name is not a
// contiguous string to query by; the href is the stable handle
const sampleLink = () => {
  const link = screen
    .getAllByRole("link")
    .find((candidate) => candidate.getAttribute("href")?.startsWith("/p#t="));
  if (!link) throw new Error("no reader link on the page");
  return link;
};

afterEach(() => {
  // the i18n store is module-global; leave "en" for the next test
  setUiLanguage("en");
});

describe("AboutPage", () => {
  test("shows the language's sample as a link into the reader", async () => {
    await renderAbout();

    expect(sampleLink().textContent).toBe(sampleContent("en"));
    // the letters are one span each; the label keeps the link's name clean
    expect(sampleLink().getAttribute("aria-label")).toBe(sampleContent("en"));
    // the same #t= payload a copied link carries, so the example exercises
    // the real reader instead of a second, drifting demo
    expect(sampleLink().getAttribute("href")).toBe(`/p#${textHash(sampleContent("en"))}`);
  });

  test("paints the sample's center with the palette's center color", async () => {
    await renderAbout();

    const center = document.querySelector(".pm-center1, .pm-center2");
    expect(center).not.toBeNull();
    expect(center?.className).toContain(CENTER_BACKGROUND);
  });

  test("follows the UI language", async () => {
    setUiLanguage("pt");
    await renderAbout("pt");

    expect(screen.getByRole("heading", { name: messages.pt["about.title"] })).toBeTruthy();
    expect(sampleLink().textContent).toBe(sampleContent("pt"));
  });

  test("links to Explore and to the source code", async () => {
    await renderAbout();

    expect(
      screen.getByRole("link", { name: messages.en["nav.explore"] }).getAttribute("href"),
    ).toBe("/explore");
    const source = screen.getByRole("link", { name: messages.en["about.source"] });
    expect(source.getAttribute("href")).toBe("https://github.com/acaua/palindromaker");
    expect(source.getAttribute("rel")).toBe("noopener noreferrer");
  });

  test("links testers to the feedback alias with a filled-in subject", async () => {
    await renderAbout();
    const link = screen.getByRole("link", { name: "Send feedback" });
    expect(link.getAttribute("href")).toBe(
      "mailto:palindromaker@acaua.dev?subject=Palindromaker%20feedback",
    );
  });
});
