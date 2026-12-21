import { render } from "@testing-library/react";
import type { RenderResult } from "@testing-library/react";
import type { ReactElement } from "react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import type { AnyRoute } from "@tanstack/react-router";
import { createTestQueryClient, TestQueryClientProvider } from "@/test/query-client";
import { AppEnvironmentProvider } from "@/components/app-environment-context";
import { openAppEnvironment } from "@/lib/app-environment";
import type { AppEnvironment } from "@/lib/app-environment";
import { validateExploreSearch } from "@/lib/explore-search";

type RenderWithRouterOptions = {
  routeTree: AnyRoute;
  initialEntry?: string;
  // defaults to a fresh app environment over the page's storage
  environment?: AppEnvironment;
};

export const renderWithRouter = ({
  routeTree,
  initialEntry = "/",
  environment = openAppEnvironment(),
}: RenderWithRouterOptions): RenderResult => {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [initialEntry] }),
  });

  return render(
    <AppEnvironmentProvider environment={environment}>
      <TestQueryClientProvider client={createTestQueryClient()}>
        <RouterProvider router={router} />
      </TestQueryClientProvider>
    </AppEnvironmentProvider>,
  );
};

export const renderAtExplore = (ui: ReactElement, initialEntry = "/explore"): RenderResult => {
  const rootRoute = createRootRoute({ component: () => <Outlet /> });
  const exploreRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/explore",
    component: () => ui,
    validateSearch: validateExploreSearch,
  });
  const pRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/p",
    component: () => null,
  });
  // DiscoverTabs links across the two Discover sections
  const communityRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/community",
    component: () => null,
  });

  return renderWithRouter({
    routeTree: rootRoute.addChildren([exploreRoute, pRoute, communityRoute]),
    initialEntry,
  });
};
