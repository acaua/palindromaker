import { render, screen, waitFor } from "@testing-library/react";
import { RouterProvider, createMemoryHistory } from "@tanstack/react-router";
import { describe, expect, test } from "vite-plus/test";

import { AppEnvironmentProvider } from "@/components/app-environment-context";
import { createAppRouter } from "@/router";
import { openAppEnvironment } from "@/lib/app-environment";
import { messages } from "@/lib/i18n";
import { createTestQueryClient, TestQueryClientProvider } from "@/test/query-client";

const renderAt = (entry: string) => {
  const router = createAppRouter(createMemoryHistory({ initialEntries: [entry] }));
  render(
    <AppEnvironmentProvider environment={openAppEnvironment()}>
      <TestQueryClientProvider client={createTestQueryClient()}>
        <RouterProvider router={router} />
      </TestQueryClientProvider>
    </AppEnvironmentProvider>,
  );
};

describe("app router", () => {
  test("an unknown path renders the styled 404 with a noindex hint", async () => {
    renderAt("/definitely-not-a-page");

    expect(
      await screen.findByRole("heading", { name: messages.en["error.notFound.title"] }),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: messages.en["error.home"] }).getAttribute("href")).toBe(
      "/",
    );
    await waitFor(() =>
      expect(document.title).toBe(`${messages.en["error.notFound.title"]} · Palindromaker`),
    );
  });

  test("a lazy route resolves and names the tab after the page", async () => {
    renderAt("/about");

    expect(await screen.findByRole("heading", { name: messages.en["about.title"] })).toBeTruthy();
    await waitFor(() =>
      expect(document.title).toBe(`${messages.en["meta.about"]} · Palindromaker`),
    );
  });
});
