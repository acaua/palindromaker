// GoatCounter analytics, React-free: main.tsx injects the script, and the
// router (src/router.tsx) counts one pageview per destination route. The
// script loads with no_onload so the initial route is counted here too — full
// page loads and SPA navigations go through the same countRoute().
import { routePath } from "@/lib/route-path";

interface CountVars {
  path: string;
  title?: string;
}

interface CountData {
  [key: string]: unknown;
  q?: string;
}

declare global {
  interface Window {
    goatcounter?: {
      no_onload?: boolean;
      count?: (vars: CountVars) => void;
      get_data?: (vars: CountVars) => CountData;
    };
  }
}

const COUNT_SCRIPT_SRC = "https://gc.zgo.at/count.js";

let enabled = false;
let lastCounted: string | null = null;
// routes counted while the script was still loading, in order
let pendingPaths: string[] = [];

const countNow = (path: string): void => {
  // the queue can hold a repeat of what was just counted; repeats are not
  // new views
  if (path === lastCounted) return;
  // an empty title stops count.js falling back to document.title, which on
  // a document route carries the document's title or preview
  window.goatcounter?.count?.({ path, title: "" });
  lastCounted = path;
};

// one pageview per route; a repeat of the path you are already on is not a
// new view
export const countRoute = (path: string): void => {
  // a document id is a local identifier, not an analytics dimension
  const normalized = routePath(path);
  // "/" is only the launcher: it replaces itself with /d/:id, so counting
  // it would record every visit to the root twice
  if (!enabled || normalized === "/" || normalized === lastCounted) return;
  // count() exists only once the script has loaded; earlier navigations
  // queue in order and are flushed on the script's load event, not lost
  if (window.goatcounter?.count) countNow(normalized);
  else if (pendingPaths[pendingPaths.length - 1] !== normalized) pendingPaths.push(normalized);
};

export const initGoatcounter = (
  url: string | undefined = import.meta.env.VITE_GOATCOUNTER_URL,
): void => {
  if (!url || enabled) return;
  enabled = true;
  // without no_onload the script counts on load by itself, and the
  // initial route would end up counted twice (by it and by countRoute)
  window.goatcounter = { no_onload: true };
  const script = document.createElement("script");
  script.async = true;
  script.dataset.goatcounter = url;
  script.src = COUNT_SCRIPT_SRC;
  script.addEventListener("load", () => {
    const counter = window.goatcounter;
    if (counter?.get_data) {
      const original = counter.get_data;
      // count.js always adds the current location.search; on a local reader
      // link that query carries ?doc=<local id>, which must not leave. The
      // referrer is cut to its origin so a same-origin URL cannot carry a
      // document path or id either.
      counter.get_data = (vars) => {
        const data = original(vars) ?? {};
        delete data.q;
        if (typeof data.r === "string" && data.r !== "") {
          try {
            data.r = new URL(data.r).origin;
          } catch {
            delete data.r;
          }
        }
        return data;
      };
    }
    if (pendingPaths.length === 0) return;
    const paths = pendingPaths;
    pendingPaths = [];
    for (const path of paths) countNow(path);
  });
  document.head.appendChild(script);
};
