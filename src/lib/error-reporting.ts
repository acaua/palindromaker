import { routePath } from "@/lib/route-path";

// Sentry's browser SDK gets the IP address by default. The app deliberately
// keeps that (the privacy note says so), but document text and local ids must
// never leave: the share fragment, the local document id and request bodies
// are removed below. No replays and no tracing are enabled.
//
// The SDK is loaded through a dynamic import scheduled at idle, so it stays
// out of the entry chunk React, the router and the first route all share and
// does not compete with the first paint. Until it is ready, handled failures
// are queued and unhandled window errors/rejections are buffered by temporary
// listeners; they are flushed once the SDK has installed its own handlers.
const MAX_EVENTS_PER_SESSION = 5;
const MAX_QUEUED_EVENTS = 20;

type ScrubbableEvent = {
  message?: string;
  exception?: { values?: Array<{ type?: string; value?: string }> };
  request?: unknown;
  user?: unknown;
  breadcrumbs?: unknown;
  extra?: unknown;
  tags?: Record<string, unknown>;
};

type ErrorSdk = Pick<typeof import("@/lib/sentry-sdk"), "init" | "captureException" | "setTag">;

let initialized = false;
let sdk: ErrorSdk | null = null;
let generation = 0;
const queued: Array<{ error: unknown; source: string }> = [];
let listening: Window | null = null;
let sent = 0;
let currentRoute = "/";
const seen = new Set<string>();

const queueError = (error: unknown, source: string): void => {
  if (queued.length < MAX_QUEUED_EVENTS) queued.push({ error, source });
};

// Sentry installs its own global handlers; until then, keep unhandled errors
// and rejections so a failure in the first render is not lost to the idle
// load. The listeners are removed in the same turn the SDK takes over.
const onWindowError = (event: ErrorEvent): void => {
  const error = event.error ?? (event.message ? new Error(event.message) : undefined);
  if (error !== undefined) queueError(error, "window");
};

const onUnhandledRejection = (event: PromiseRejectionEvent): void => {
  queueError(event.reason, "unhandledrejection");
};

const detachWindowListeners = (): void => {
  if (!listening) return;
  listening.removeEventListener("error", onWindowError);
  listening.removeEventListener("unhandledrejection", onUnhandledRejection);
  listening = null;
};

const attachWindowListeners = (): void => {
  if (typeof window === "undefined") return;
  listening = window;
  window.addEventListener("error", onWindowError);
  window.addEventListener("unhandledrejection", onUnhandledRejection);
};

const scheduleIdle = (task: () => void): void => {
  if (typeof window !== "undefined" && typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(task, { timeout: 2000 });
    return;
  }
  setTimeout(task, 0);
};

declare const __SENTRY_RELEASE__: string | undefined;
declare const __SENTRY_ENVIRONMENT__: string | undefined;

const enabledByDefault = (): boolean =>
  import.meta.env.PROD || import.meta.env.VITE_SENTRY_ENABLE === "1";

export const scrubText = (value: string): string =>
  value
    .replace(/#t=[^\s"'<>]+/gi, "#t=[redacted]")
    .replace(/([?&]doc=)[^\s&"'<>]+/gi, "$1[redacted]")
    .replace(/\/d\/[^\s"'<>]+/gi, "/d/:id")
    .replace(/at:\/\/[^\s"'<>]+/gi, "at://[redacted]");

export const scrubEvent = <T extends ScrubbableEvent>(event: T): T => {
  // the SDK's HTTP integration puts the URL (including ?doc=) and headers in
  // request; the error boundary puts the tree in extra; neither is needed.
  delete event.request;
  delete event.user;
  delete event.breadcrumbs;
  delete event.extra;
  if (event.tags) event.tags.route = currentRoute;
  else event.tags = { route: currentRoute };
  if (event.message) event.message = scrubText(event.message);
  for (const value of event.exception?.values ?? []) {
    if (value.value) value.value = scrubText(value.value);
  }
  return event;
};

const eventKey = (event: ScrubbableEvent): string => {
  const first = event.exception?.values?.[0];
  const key = `${first?.type ?? ""}:${first?.value ?? event.message ?? "unknown"}`;
  return key.slice(0, 300);
};

// One event per distinct error per page session, and a small hard cap so an
// error loop in a hot path cannot exhaust the free plan's monthly quota.
const allowEvent = (event: ScrubbableEvent): boolean => {
  const key = eventKey(event);
  if (seen.has(key) || sent >= MAX_EVENTS_PER_SESSION) return false;
  seen.add(key);
  sent += 1;
  return true;
};

export interface ErrorReportingOptions {
  dsn?: string;
  enabled?: boolean;
  release?: string;
  environment?: string;
}

// Returns true when reporting was accepted — enabled, a DSN is present and
// no init is already pending — and the SDK load was scheduled. The SDK itself
// initializes asynchronously; a failed chunk load turns reporting back off.
// Without a DSN (local dev, tests, a preview without Sentry configured)
// calls are inert.
export const initErrorReporting = ({
  dsn = import.meta.env.VITE_SENTRY_DSN,
  enabled = enabledByDefault(),
  release = typeof __SENTRY_RELEASE__ === "undefined" ? "" : __SENTRY_RELEASE__,
  environment = typeof __SENTRY_ENVIRONMENT__ === "undefined"
    ? import.meta.env.MODE
    : __SENTRY_ENVIRONMENT__,
}: ErrorReportingOptions = {}): boolean => {
  if (!enabled || !dsn || initialized) return false;
  initialized = true;
  const run = ++generation;
  attachWindowListeners();
  scheduleIdle(() => {
    if (generation !== run || !initialized) return;
    void import("@/lib/sentry-sdk")
      .then((Sentry) => {
        // a reset (tests) or a newer init supersedes this load
        if (generation !== run || !initialized) return;
        detachWindowListeners();
        sdk = Sentry;
        Sentry.init({
          dsn,
          release: release || undefined,
          environment,
          tracesSampleRate: 0,
          ignoreErrors: ["AbortError", "TimeoutError", "ResizeObserver loop limit exceeded"],
          beforeSend(event) {
            const scrubbed = scrubEvent(event);
            return allowEvent(scrubbed) ? scrubbed : null;
          },
        });
        Sentry.setTag("route", currentRoute);
        for (const item of queued.splice(0)) {
          Sentry.captureException(item.error, { tags: { source: item.source } });
        }
      })
      // error reporting must never break the app; a failed chunk load turns
      // reporting off and drops buffered work instead of leaving a queue
      // that can never drain. A superseded load must leave the newer init's
      // listeners alone, so check the guard before detaching.
      .catch(() => {
        if (generation !== run) return;
        detachWindowListeners();
        initialized = false;
        sdk = null;
        queued.length = 0;
      });
  });
  return true;
};

export const captureError = (error: unknown, source: string): void => {
  if (!initialized) return;
  if (sdk) {
    sdk.captureException(error, { tags: { source } });
    return;
  }
  queueError(error, source);
};

export const setErrorRoute = (pathname: string): void => {
  currentRoute = routePath(pathname);
  sdk?.setTag("route", currentRoute);
};

// Tests re-import the module or call this; production never does.
export const resetErrorReportingForTests = (): void => {
  generation += 1;
  initialized = false;
  detachWindowListeners();
  sdk = null;
  queued.length = 0;
  sent = 0;
  currentRoute = "/";
  seen.clear();
};
