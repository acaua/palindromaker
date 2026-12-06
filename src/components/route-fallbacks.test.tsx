import { fireEvent, render, screen } from "@testing-library/react";
import { createRootRoute, createRoute, Outlet } from "@tanstack/react-router";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";

import RouteError from "@/components/route-error";
import RouteNotFound from "@/components/route-not-found";
import { messages, setUiLanguage } from "@/lib/i18n";
import { renderWithRouter } from "@/test/render-with-router";

afterEach(() => {
  setUiLanguage("en");
});

const renderNotFound = async () => {
  const rootRoute = createRootRoute({ component: () => <Outlet /> });
  const homeRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/",
    component: RouteNotFound,
  });
  renderWithRouter({ routeTree: rootRoute.addChildren([homeRoute]) });
  await screen.findByRole("heading", { name: messages.en["error.notFound.title"] });
};

describe("RouteNotFound", () => {
  test("reads the 404 copy and links home", async () => {
    await renderNotFound();

    expect(screen.getByText(messages.en["error.notFound.body"])).toBeTruthy();
    expect(screen.getByRole("link", { name: messages.en["error.home"] }).getAttribute("href")).toBe(
      "/",
    );
  });

  test("asks crawlers not to index the mistyped URL", async () => {
    await renderNotFound();

    expect(document.querySelector('meta[name="robots"]')?.getAttribute("content")).toBe("noindex");
  });
});

describe("RouteError", () => {
  test("shows generic copy, never the raw error", () => {
    render(<RouteError error={new Error("a secret render failure")} reset={vi.fn()} />);

    expect(screen.getByRole("heading", { name: messages.en["error.generic.title"] })).toBeTruthy();
    expect(screen.getByText(messages.en["error.generic.body"])).toBeTruthy();
    expect(screen.queryByText(/a secret render failure/)).toBeNull();
  });

  test("retry calls reset and the home link is a plain anchor", () => {
    const reset = vi.fn();
    render(<RouteError error={new Error("boom")} reset={reset} />);

    fireEvent.click(screen.getByRole("button", { name: messages.en["error.retry"] }));
    expect(reset).toHaveBeenCalledOnce();

    const home = screen.getByRole("link", { name: messages.en["error.home"] });
    expect(home.getAttribute("href")).toBe("/");
  });
});
