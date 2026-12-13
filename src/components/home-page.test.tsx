import { cleanup, render, screen } from "@testing-library/react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
  useParams,
} from "@tanstack/react-router";
import { afterEach, describe, expect, test } from "vite-plus/test";

import { AppEnvironmentProvider } from "@/components/app-environment-context";
import HomePage from "@/components/home-page";
import { openAppEnvironment } from "@/lib/app-environment";
import { SAMPLE_CONTENT } from "@/lib/sample";
import { setUiLanguage } from "@/lib/i18n";
import { MemoryStorage } from "@/test/storages";

const DocProbe = () => {
  const { id } = useParams({ strict: false }) as { id: string };
  return <p data-testid="doc">{id}</p>;
};

afterEach(() => {
  cleanup();
  setUiLanguage("en");
});

describe("HomePage", () => {
  test("starts a new document in the current UI language, not the page-load one", async () => {
    const storage = new MemoryStorage();
    // the app opened in Portuguese, then the reader switched the UI to English
    const environment = openAppEnvironment({ storage, detectedLanguages: ["pt"] });
    expect(environment.uiLanguage).toBe("pt");
    setUiLanguage("en");

    const rootRoute = createRootRoute({ component: () => <Outlet /> });
    const homeRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/",
      component: HomePage,
    });
    const documentRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/d/$id",
      component: DocProbe,
    });
    const router = createRouter({
      routeTree: rootRoute.addChildren([homeRoute, documentRoute]),
      history: createMemoryHistory({ initialEntries: ["/"] }),
    });

    render(
      <AppEnvironmentProvider environment={environment}>
        <RouterProvider router={router} />
      </AppEnvironmentProvider>,
    );

    const id = (await screen.findByTestId("doc")).textContent ?? "";
    expect(id).not.toBe("");
    expect(await environment.documents.readText(id)).toBe(SAMPLE_CONTENT);
  });
});
