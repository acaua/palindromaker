vi.mock("@/lib/error-reporting", () => ({ captureError: vi.fn() }));

import { StrictMode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  Outlet,
  RouterProvider,
  useParams,
} from "@tanstack/react-router";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";

import { AppEnvironmentProvider } from "@/components/app-environment-context";
import HomePage from "@/components/home-page";
import { openAppEnvironment } from "@/lib/app-environment";
import type { AppEnvironment } from "@/lib/app-environment";
import { localBackend } from "@/lib/content-backend";
import { captureError } from "@/lib/error-reporting";
import { setUiLanguage } from "@/lib/i18n";
import { textHash } from "@/lib/share-link";
import { MemoryStorage } from "@/test/storages";

const DocProbe = () => {
  const { id } = useParams({ strict: false }) as { id: string };
  return <p data-testid="doc">{id}</p>;
};

const renderHome = (environment: AppEnvironment, { strict = false } = {}) => {
  const rootRoute = createRootRoute({
    component: () => (
      <>
        <Link to="/about">About</Link>
        <Outlet />
      </>
    ),
  });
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
  const aboutRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/about",
    component: () => <p data-testid="about">About page</p>,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([homeRoute, documentRoute, aboutRoute]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });

  const tree = (
    <AppEnvironmentProvider environment={environment}>
      <RouterProvider router={router} />
    </AppEnvironmentProvider>
  );
  render(strict ? <StrictMode>{tree}</StrictMode> : tree);
  return router;
};

// HomePage reads the share fragment from the browser URL, like a cold load
const setBrowserLocation = (url: string): void => {
  window.history.replaceState(null, "", url);
};

const newEnvironment = (
  storage = new MemoryStorage(),
  windowStorage = new MemoryStorage(),
): AppEnvironment => openAppEnvironment({ storage, detectedLanguages: ["en"], windowStorage });

afterEach(() => {
  cleanup();
  setUiLanguage("en");
  setBrowserLocation("/");
});

describe("HomePage", () => {
  test("a first visit starts blank", async () => {
    const environment = newEnvironment();
    renderHome(environment);

    const id = (await screen.findByTestId("doc")).textContent ?? "";
    expect(id).not.toBe("");
    expect(await environment.documents.readText(id)).toBe("");
  });

  test("starts a new blank document even when a remembered document exists", async () => {
    const environment = newEnvironment();
    const existing = await environment.documents.create({ text: "Never odd or even", index: true });
    expect(existing).not.toBeNull();
    environment.prefs.write({ lastDocId: existing! });
    environment.windowSession.write({ currentDocId: existing! });

    const router = renderHome(environment);

    const id = (await screen.findByTestId("doc")).textContent ?? "";
    expect(id).not.toBe("");
    expect(id).not.toBe(existing);
    expect(router.state.location.pathname).toBe(`/d/${id}`);
    expect(await environment.documents.readText(id)).toBe("");
  });

  test("a second visit replaces an untouched blank document", async () => {
    const environment = newEnvironment();

    renderHome(environment);
    const first = (await screen.findByTestId("doc")).textContent ?? "";
    expect(await environment.documents.readText(first)).toBe("");
    cleanup();

    renderHome(environment);
    const second = (await screen.findByTestId("doc")).textContent ?? "";
    expect(second).not.toBe("");
    expect(second).not.toBe(first);
    expect(await environment.documents.readText(second)).toBe("");
  });

  test("a dangling last-document pointer does not stop a new document", async () => {
    const environment = newEnvironment();
    environment.prefs.write({ lastDocId: "not-a-document" });

    const router = renderHome(environment);

    const id = (await screen.findByTestId("doc")).textContent ?? "";
    expect(id).not.toBe("");
    expect(router.state.location.pathname).toBe(`/d/${id}`);
    expect(await environment.documents.readText(id)).toBe("");
    expect(environment.prefs.read().lastDocId).toBe(id);
  });

  test("?new=1 starts a fresh blank document instead of resuming the last one", async () => {
    const environment = newEnvironment();
    const existing = await environment.documents.create({ text: "Level", index: true });
    environment.prefs.write({ lastDocId: existing! });
    setBrowserLocation("/?new=1");

    const router = renderHome(environment);

    const id = (await screen.findByTestId("doc")).textContent ?? "";
    expect(id).not.toBe("");
    expect(id).not.toBe(existing);
    expect(router.state.location.pathname).toBe(`/d/${id}`);
    expect(router.state.location.searchStr).toBe("");
    expect(await environment.documents.readText(id)).toBe("");
    expect(environment.windowSession.read().currentDocId).toBe(id);
  });

  test("turns a shared #t= fragment into a new library document and clears it", async () => {
    const environment = newEnvironment();
    setBrowserLocation(`/#${textHash("Level")}`);

    const router = renderHome(environment);

    const id = (await screen.findByTestId("doc")).textContent ?? "";
    expect(id).not.toBe("");
    expect(router.state.location.pathname).toBe(`/d/${id}`);
    expect(await environment.documents.readText(id)).toBe("Level");
    expect(environment.documents.meta(id)).not.toBeNull();
    expect(environment.prefs.read().lastDocId).toBe(id);
    expect(window.location.hash).toBe("");
  });

  test("a palindrome opened from a post is titled with its author", async () => {
    const environment = newEnvironment();
    setBrowserLocation(`/?by=ana.bsky.social#${textHash("Level")}`);

    renderHome(environment);

    const id = (await screen.findByTestId("doc")).textContent ?? "";
    expect(environment.documents.meta(id)?.title).toBe("Based on @ana.bsky.social");
  });

  test("StrictMode's double effect creates only one document", async () => {
    const environment = newEnvironment();
    setBrowserLocation(`/#${textHash("Level")}`);

    renderHome(environment, { strict: true });

    const id = (await screen.findByTestId("doc")).textContent ?? "";
    expect(id).not.toBe("");
    expect(await environment.documents.readText(id)).toBe("Level");
    expect(environment.documents.index().index.documents).toHaveLength(1);
    expect(window.location.hash).toBe("");
  });

  test("returns to the library document named by ?from= instead of creating a duplicate", async () => {
    const environment = newEnvironment();
    const id = await environment.documents.create({ text: "Never odd or even", index: true });
    expect(id).not.toBeNull();
    setBrowserLocation(`/?from=${id}#${textHash("Level")}`);

    const router = renderHome(environment);

    expect((await screen.findByTestId("doc")).textContent).toBe(id);
    expect(router.state.location.pathname).toBe(`/d/${id}`);
    expect(environment.documents.index().index.documents).toHaveLength(1);
    expect(await environment.documents.readText(id!)).toBe("Never odd or even");
    expect(window.location.hash).toBe("");
  });

  test("keeps a shared fragment on failure and retries when asked", async () => {
    const storage = new MemoryStorage();
    const base = localBackend(storage);
    let attempts = 0;
    const failing = {
      ...base,
      writeDoc: async (id: string, json: string, expected?: string | null) => {
        attempts += 1;
        if (attempts === 1) return "failed" as const;
        if (attempts === 2) throw new Error("disk unavailable");
        return base.writeDoc(id, json, expected);
      },
    };
    const environment = openAppEnvironment({
      storage,
      detectedLanguages: ["en"],
      backend: failing,
    });
    setBrowserLocation(`/#${textHash("Level")}`);

    const router = renderHome(environment);

    // a refused write fails without consuming the fragment
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Couldn’t open or create a document in this browser.",
    );
    expect(window.location.hash).toBe(`#${textHash("Level")}`);
    expect(router.state.location.pathname).toBe("/");

    // an unexpected throw is reported as the same retryable failure
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Couldn’t open or create a document in this browser.",
    );
    expect(window.location.hash).toBe(`#${textHash("Level")}`);

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    const id = (await screen.findByTestId("doc")).textContent ?? "";
    expect(id).not.toBe("");
    expect(router.state.location.pathname).toBe(`/d/${id}`);
    expect(await environment.documents.readText(id)).toBe("Level");
    expect(window.location.hash).toBe("");
  });

  test("Retry moves focus from the removed button to the loading status", async () => {
    const storage = new MemoryStorage();
    const base = localBackend(storage);
    let attempts = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const failing = {
      ...base,
      writeDoc: async (id: string, json: string, expected?: string | null) => {
        attempts += 1;
        if (attempts === 1) return "failed" as const;
        await gate;
        return base.writeDoc(id, json, expected);
      },
    };
    const environment = openAppEnvironment({
      storage,
      detectedLanguages: ["en"],
      backend: failing,
    });
    setBrowserLocation(`/#${textHash("Level")}`);

    renderHome(environment);
    await screen.findByRole("alert");

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("status")).toBe(document.activeElement);
    release();
    await screen.findByTestId("doc");
  });

  test("reports a failed cleanup of an abandoned share document", async () => {
    const storage = new MemoryStorage();
    const base = localBackend(storage);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let entered!: () => void;
    const writeEntered = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const failingCleanup = {
      ...base,
      writeDoc: async (id: string, json: string, expected?: string | null) => {
        entered();
        await gate;
        return base.writeDoc(id, json, expected);
      },
      writeBatch: async () => {
        throw new Error("purge failed");
      },
    };
    const environment = openAppEnvironment({
      storage,
      detectedLanguages: ["en"],
      backend: failingCleanup,
    });
    setBrowserLocation(`/#${textHash("Level")}`);

    renderHome(environment);
    await writeEntered;
    fireEvent.click(screen.getByRole("link", { name: "About" }));
    expect(await screen.findByTestId("about")).not.toBeNull();

    release();
    await waitFor(() =>
      expect(captureError).toHaveBeenCalledWith(
        expect.objectContaining({ message: "purge failed" }),
        "launch",
      ),
    );
    expect(environment.documents.index().index.documents).toHaveLength(0);
  });

  test("stops an in-flight launch after the visitor leaves the route", async () => {
    const storage = new MemoryStorage();
    const base = localBackend(storage);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let entered!: () => void;
    const writeEntered = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const slow = {
      ...base,
      writeDoc: async (id: string, json: string, expected?: string | null) => {
        entered();
        await gate;
        return base.writeDoc(id, json, expected);
      },
    };
    const environment = openAppEnvironment({
      storage,
      detectedLanguages: ["en"],
      backend: slow,
    });
    setBrowserLocation(`/#${textHash("Level")}`);

    const router = renderHome(environment);
    await writeEntered;

    fireEvent.click(screen.getByRole("link", { name: "About" }));
    expect(await screen.findByTestId("about")).not.toBeNull();
    expect(router.state.location.pathname).toBe("/about");

    release();
    // the abandoned share is cleaned up rather than left in the library
    await waitFor(() => expect(environment.documents.index().index.documents).toHaveLength(0));
    expect(router.state.location.pathname).toBe("/about");
    expect(screen.queryByTestId("doc")).toBeNull();
  });
});
