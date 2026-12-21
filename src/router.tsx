import { lazy, Suspense, useEffect } from "react";
import type { ComponentType, LazyExoticComponent } from "react";
import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  redirect,
  useRouterState,
} from "@tanstack/react-router";
import type { RouterHistory } from "@tanstack/react-router";

import RouteError from "@/components/route-error";
import RouteNotFound from "@/components/route-not-found";
import RoutePending from "@/components/route-pending";
import SiteHeader from "@/components/site-header";
import SkipLink from "@/components/skip-link";
import { useRouteTitle } from "@/hooks/use-route-title";
import { setErrorRoute } from "@/lib/error-reporting";
import { countRoute } from "@/lib/goatcounter";
import { validateDailySearch, validateDocumentSearch } from "@/lib/challenge-search";
import { validateExploreSearch } from "@/lib/explore-search";
import { resetPageView } from "@/lib/page-focus";
import { validateHomeSearch } from "@/lib/source-doc";

type PageModule = { default: ComponentType };
type Page = LazyExoticComponent<ComponentType> & { preload: () => Promise<PageModule> };

// React.lazy rather than the router's lazyRouteComponent: the latter calls
// React.use() conditionally, which React 19 warns about on every first
// render. Attaching `preload` keeps the router's intent preloading working.
const lazyPage = (load: () => Promise<PageModule>): Page =>
  Object.assign(lazy(load), { preload: load });

const HomePage = lazyPage(() => import("@/components/home-page"));
const DailyChallengePage = lazyPage(() => import("@/components/daily-challenge-page"));
const DocumentPage = lazyPage(() => import("@/components/document-page"));
const ReaderPage = lazyPage(() => import("@/components/reader-page"));
const AboutPage = lazyPage(() => import("@/components/about-page"));
const ExplorePage = lazyPage(() => import("@/components/explore-page"));
const SavedPage = lazyPage(() => import("@/components/saved-page"));

// The route swap now happens after a lazy chunk resolves, so the old
// pathname effect would focus before the new page's h1 existed. This mounts
// with the page instead: after the page's own effects (the editor's autofocus
// must win), and only for navigations — a first page load keeps the browser's
// scroll restoration and focus. The flag is module-wide because it spans
// route mounts.
let hasMountedRoute = false;
const RouteFocus = () => {
  useEffect(() => {
    if (!hasMountedRoute) {
      hasMountedRoute = true;
      return;
    }
    resetPageView();
  }, []);
  return null;
};

const withFocus = (Component: Page) => () => (
  <Suspense fallback={<RoutePending />}>
    <Component />
    <RouteFocus />
  </Suspense>
);

// the shell every route renders inside: the sticky header plus the routed
// page. The router owns the chrome, pages own their content.
const RootLayout = () => {
  const pathname = useRouterState({
    select: ({ location }) => location.pathname,
  });

  // one GoatCounter pageview per route, the first included: the script is
  // told no_onload, so nothing counts by itself (see lib/goatcounter.ts)
  useEffect(() => {
    countRoute(pathname);
    setErrorRoute(pathname);
  }, [pathname]);

  useRouteTitle();

  return (
    <div className="flex min-h-dvh flex-col">
      <SkipLink />
      <SiteHeader />
      <Outlet />
    </div>
  );
};

const rootRoute = createRootRoute({ component: RootLayout });

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: withFocus(HomePage),
  validateSearch: validateHomeSearch,
});

const dailyRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/daily",
  component: withFocus(DailyChallengePage),
  validateSearch: validateDailySearch,
});

// the community archive moved onto the Challenge page
const communityRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/community",
  beforeLoad: () => {
    throw redirect({ to: "/daily", replace: true });
  },
});

const documentRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/d/$id",
  component: withFocus(DocumentPage),
  validateSearch: validateDocumentSearch,
});

const readerRoute = createRoute({
  getParentRoute: () => rootRoute,
  // a destination, not a browsable page: it is reached through shared
  // links, so it stays out of NAV_ENTRIES
  path: "/p",
  component: withFocus(ReaderPage),
});

const aboutRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/about",
  component: withFocus(AboutPage),
});

const exploreRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/explore",
  component: withFocus(ExplorePage),
  validateSearch: validateExploreSearch,
});

const savedRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/saved",
  component: withFocus(SavedPage),
});

export const routeTree = rootRoute.addChildren([
  indexRoute,
  dailyRoute,
  communityRoute,
  documentRoute,
  readerRoute,
  aboutRoute,
  exploreRoute,
  savedRoute,
]);

// One factory keeps the app and the tests on the same defaults. Intent
// preload makes a hovered/touched link's chunk ready before the click, so
// the lazy route does not feel slower than the old eager one.
export const createAppRouter = (history?: RouterHistory) =>
  createRouter({
    routeTree,
    ...(history ? { history } : {}),
    defaultPreload: "intent",
    defaultPendingComponent: RoutePending,
    defaultErrorComponent: RouteError,
    defaultNotFoundComponent: RouteNotFound,
  });

export const router = createAppRouter();

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
