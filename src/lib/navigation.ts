import type { MessageKey } from "@/lib/i18n";

// the site header's pages, in order. The header maps over this table, so a
// future page is one entry here plus one route in src/router.tsx. Plain
// data, like the i18n tables, so src/lib/ stays React-free.
export type NavEntry = {
  path: "/" | "/daily" | "/community" | "/about" | "/explore" | "/saved";
  labelKey: MessageKey;
  // an entry can own more than its exact route: the editor lives at /d/:id,
  // but its menu link is the launcher at /
  activeWhen?: (pathname: string) => boolean;
};

export const NAV_ENTRIES: readonly NavEntry[] = [
  {
    path: "/",
    labelKey: "nav.editor",
    activeWhen: (pathname) => pathname === "/" || pathname.startsWith("/d/"),
  },
  { path: "/daily", labelKey: "nav.daily" },
  {
    path: "/explore",
    labelKey: "nav.discover",
    // the community archive is the second section behind Discover
    activeWhen: (pathname) => pathname === "/explore" || pathname === "/community",
  },
  { path: "/saved", labelKey: "nav.saved" },
  { path: "/about", labelKey: "nav.about" },
];
