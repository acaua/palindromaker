import { act, fireEvent, screen, within } from "@testing-library/react";
import { createRootRoute, createRoute, Outlet } from "@tanstack/react-router";
import { afterEach, describe, expect, test } from "vite-plus/test";

import SiteHeader from "@/components/site-header";
import { messages, setUiLanguage, UI_LANGUAGES } from "@/lib/i18n";
import { setLiveDocumentId } from "@/lib/live-document";
import type { UiLanguage } from "@/lib/i18n";
import { ABOUT_ENTRY, NAV_ENTRIES } from "@/lib/navigation";
import { renderWithRouter } from "@/test/render-with-router";

// the header wrapped in a router, with stub pages standing in for the real
// routes: the header is the unit under test, and stubs keep TipTap out of
// the render. Awaits the routed page because the router resolves its
// initial location asynchronously and RouterProvider's first paint is empty.
const renderHeader = async (initial: string = "/") => {
  const rootRoute = createRootRoute({
    component: () => (
      <>
        <SiteHeader />
        <Outlet />
      </>
    ),
  });
  const homeRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/",
    component: () => <p>home page</p>,
  });
  const aboutRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/about",
    component: () => <p>about page</p>,
  });
  const documentRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/d/$id",
    component: () => <p>document page</p>,
  });
  renderWithRouter({
    routeTree: rootRoute.addChildren([homeRoute, aboutRoute, documentRoute]),
    initialEntry: initial,
  });
  await screen.findByText(
    initial === "/about" ? "about page" : initial.startsWith("/d/") ? "document page" : "home page",
  );
};

// the panel the ☰ controls; its id is whatever aria-controls points at
const menuButton = () => screen.getByRole("button", { name: "Menu" });
const menuPanel = () => {
  const id = menuButton().getAttribute("aria-controls");
  if (!id) throw new Error("the menu button has no aria-controls");
  const panel = document.getElementById(id);
  if (!panel) throw new Error("no element matches the menu's aria-controls");
  return panel;
};

afterEach(() => {
  // the i18n and live-document stores are module-global; leave them clean
  setUiLanguage("en");
  setLiveDocumentId(null);
});

describe("SiteHeader", () => {
  test("renders a link for every nav entry, labelled by the table", async () => {
    await renderHeader();

    for (const { path, labelKey } of NAV_ENTRIES) {
      const link = screen.getByRole("link", {
        name: messages.en[labelKey],
      });
      expect(link.getAttribute("href")).toBe(path);
    }
  });

  test("resolves the nav labels in every UI language", async () => {
    await renderHeader();

    for (const lang of UI_LANGUAGES) {
      act(() => setUiLanguage(lang as UiLanguage));
      for (const { labelKey } of NAV_ENTRIES) {
        expect(screen.getByRole("link", { name: messages[lang][labelKey] }));
      }
    }
  });

  test("the menu holds About and the interface language", async () => {
    await renderHeader();
    expect(screen.queryByRole("link", { name: "About" })).toBeNull();

    fireEvent.click(menuButton());

    const about = within(menuPanel()).getByRole("link", {
      name: messages.en[ABOUT_ENTRY.labelKey],
    });
    expect(about.getAttribute("href")).toBe("/about");
    expect(
      within(menuPanel()).getByRole("combobox", { name: "Interface language" }),
    ).not.toBeNull();
  });

  test("marks the active page and keeps up after navigating", async () => {
    await renderHeader();

    const editor = screen.getByRole("link", { name: "Write" });
    expect(editor.getAttribute("aria-current")).toBe("page");
    fireEvent.click(menuButton());
    const about = within(menuPanel()).getByRole("link", { name: "About" });
    expect(about.getAttribute("aria-current")).toBeNull();

    fireEvent.click(about);
    await screen.findByText("about page");

    fireEvent.click(menuButton());
    expect(
      within(menuPanel()).getByRole("link", { name: "About" }).getAttribute("aria-current"),
    ).toBe("page");
    expect(editor.getAttribute("aria-current")).toBeNull();
  });

  test("marks the editor entry while a live document is open", async () => {
    setLiveDocumentId("test");
    await renderHeader("/d/test?challenge=en-contains-moon");

    const editor = screen.getByRole("link", { name: "Write" });
    expect(editor.getAttribute("aria-current")).toBe("page");
    // both the Editor link and the brand stay on this document, so clicking
    // them cannot remount the editor and lose its undo history; an attached
    // challenge survives too
    expect(editor.getAttribute("href")).toBe("/d/test?challenge=en-contains-moon");
    for (const brand of screen.getAllByRole("link", { name: "Palindromaker" })) {
      expect(brand.getAttribute("href")).toBe("/d/test?challenge=en-contains-moon");
    }
  });

  test("off a live document the brand opens the Library and Write starts a new palindrome", async () => {
    await renderHeader("/d/missing");

    expect(screen.getByRole("link", { name: "Write" }).getAttribute("href")).toBe("/");
    for (const brand of screen.getAllByRole("link", { name: "Palindromaker" })) {
      expect(brand.getAttribute("href")).toBe("/saved");
    }
  });

  test("the brand opens the Library outside a document", async () => {
    await renderHeader("/about");

    for (const brand of screen.getAllByRole("link", { name: "Palindromaker" })) {
      expect(brand.getAttribute("href")).toBe("/saved");
    }
  });

  test("the ☰ toggles the menu panel", async () => {
    await renderHeader();

    expect(menuButton().getAttribute("aria-expanded")).toBe("false");
    expect(menuPanel().hasAttribute("hidden")).toBe(true);

    fireEvent.click(menuButton());

    expect(menuButton().getAttribute("aria-expanded")).toBe("true");
    expect(menuPanel().hasAttribute("hidden")).toBe(false);

    fireEvent.click(menuButton());

    expect(menuButton().getAttribute("aria-expanded")).toBe("false");
    expect(menuPanel().hasAttribute("hidden")).toBe(true);
  });

  test("the menu panel carries the feedback link", async () => {
    await renderHeader();
    fireEvent.click(menuButton());

    const link = within(menuPanel()).getByRole("link", { name: "Send feedback" });
    expect(link.getAttribute("href")).toBe(
      "mailto:palindromaker@acaua.dev?subject=Palindromaker%20feedback",
    );
  });

  test("Escape closes the menu and refocuses the ☰ button", async () => {
    await renderHeader();
    fireEvent.click(menuButton());

    fireEvent.keyDown(document, { key: "Escape" });

    expect(menuButton().getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(menuButton());
  });

  test("a click outside the header closes the menu", async () => {
    await renderHeader();
    fireEvent.click(menuButton());
    expect(menuButton().getAttribute("aria-expanded")).toBe("true");

    fireEvent.pointerDown(screen.getByText("home page"));

    expect(menuButton().getAttribute("aria-expanded")).toBe("false");
  });

  test("navigating from the panel closes it", async () => {
    await renderHeader();
    fireEvent.click(menuButton());

    fireEvent.click(within(menuPanel()).getByRole("link", { name: "About" }));
    await screen.findByText("about page");

    expect(menuButton().getAttribute("aria-expanded")).toBe("false");
    // re-queried: the menu remounts with the route, so this is the new
    // panel, closed
    expect(menuPanel().hasAttribute("hidden")).toBe(true);
  });

  test("clicking the page you are already on also closes the menu", async () => {
    await renderHeader();
    fireEvent.click(menuButton());

    const panel = menuPanel();
    fireEvent.click(within(panel).getByRole("link", { name: "Write" }));

    expect(menuButton().getAttribute("aria-expanded")).toBe("false");
  });
});
