import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { createRootRoute, createRoute, Outlet } from "@tanstack/react-router";
import type { ReactElement } from "react";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";

import Reader from "@/components/reader";
import ReaderPage from "@/components/reader-page";
import { useBlueskyPost } from "@/hooks/use-bluesky-post";
import { useOpenPost } from "@/hooks/use-open-post";
import { DOCS_INDEX_KEY, docKey } from "@/lib/documents";
import { textToDoc } from "@/lib/share-link";
import { BSKY_URI, makePost } from "@/test/bluesky-post";
import { renderWithRouter } from "@/test/render-with-router";

vi.mock("@/hooks/use-bluesky-post", () => ({ useBlueskyPost: vi.fn() }));
// the real embed mounts an iframe, which happy-dom would try to load
vi.mock("@/components/bluesky-embed", () => ({ default: () => <div data-testid="embed" /> }));

afterEach(cleanup);

afterEach(() => {
  window.location.hash = "";
  vi.restoreAllMocks();
});

describe("Reader", () => {
  const region = (container: HTMLElement) => container.querySelector('[role="region"]');
  const pivots = (container: HTMLElement) =>
    region(container)?.querySelectorAll(".letter-pivot") ?? [];
  const mirrors = (container: HTMLElement) =>
    region(container)?.querySelectorAll(".letter-mirror") ?? [];

  test("renders the shared text as static semantic text with center marks", async () => {
    const view = await renderRouted(<Reader text="A b, b a" />);
    await screen.findByText("Copy text");

    // no editable surface, no textbox: read-only is structural now
    expect(view.container.querySelector("[contenteditable]")).toBeNull();
    expect(region(view.container)?.getAttribute("contenteditable")).toBeNull();
    expect(region(view.container)?.textContent).toContain("A b, b a");
    // the shared content is always a palindrome when produced by the share
    // button, so both center halves stay marked
    expect(region(view.container)?.querySelectorAll("span.letter-center-first")).toHaveLength(1);
    expect(region(view.container)?.querySelectorAll("span.letter-center-second")).toHaveLength(1);
    expect(region(view.container)?.querySelectorAll("p")).toHaveLength(1);
  });

  test("states the palindrome verdict", async () => {
    await renderRouted(<Reader text="A b, b a" />);
    await screen.findByText("Copy text");
    const status = screen.getByRole("status");
    expect(status.textContent).toBe("Palindrome");
    // the verdict shares the card footer with the actions, as in the editor
    expect(status.closest("footer")).not.toBeNull();
    cleanup();

    await renderRouted(<Reader text="hello world" />);
    await screen.findByText("Copy text");
    // the first and last letters disagree at once: the status names them and
    // the text shows them as black blocks
    expect(screen.getByRole("status").textContent).toBe("“h” and “d” don’t match");
    const clash = [...document.querySelectorAll(".letter-clash")];
    expect(clash.map((letter) => letter.textContent)).toEqual(["h", "d"]);
    const broken = [...document.querySelectorAll(".letter-broken")];
    expect(broken.map((run) => run.textContent)).toEqual(["hello world"]);
    expect(document.querySelector("[class*=letter-center]")).toBeNull();
  });

  test("tapping a letter lights its mirror pair", async () => {
    const view = await renderRouted(<Reader text="A b, b a" />);
    await screen.findByText("Copy text");

    const letter = view.container.querySelector<HTMLElement>('[data-step="0"]');
    expect(letter).not.toBeNull();
    fireEvent.click(letter!);

    expect(pivots(view.container)).toHaveLength(1);
    expect(mirrors(view.container)).toHaveLength(1);
    // the letter tapped is the pivot, even in the pair the reader opens on
    fireEvent.click(view.container.querySelectorAll<HTMLElement>('[data-step="0"]')[1]!);
    expect(pivots(view.container)[0]?.textContent).toBe("a");
    fireEvent.click(letter!);

    // these two are the outer pair, so each tint is its own half's
    expect(pivots(view.container)[0]?.className).toContain("letter-tint-first");
    expect(mirrors(view.container)[0]?.className).toContain("letter-tint-second");
  });

  test("does not pivot while text is selected", async () => {
    const view = await renderRouted(<Reader text="A b, b a" />);
    await screen.findByText("Copy text");
    vi.spyOn(window, "getSelection").mockReturnValue({ isCollapsed: false } as Selection);

    fireEvent.click(view.container.querySelector<HTMLElement>('[data-step="1"]')!);
    // the swipe accelerant shares the guard: a selection is never stepped
    fireEvent.touchStart(region(view.container)!, { touches: [{ clientX: 200, clientY: 9 }] });
    fireEvent.touchEnd(region(view.container)!, { changedTouches: [{ clientX: 90, clientY: 9 }] });

    // still on the pair it opened with
    expect(pivots(view.container)[0]?.textContent).toBe("A");
  });

  test("the stepper steps, centres and stops at the boundaries", async () => {
    await renderRouted(<Reader text="A b, b a" />);
    await screen.findByText("Copy text");
    const label = () => document.getElementById("reader-step-label")!.textContent;

    const next = screen.getByRole("button", { name: "Next pair" });
    const prev = screen.getByRole("button", { name: "Previous pair" });
    // it opens on the first pair, so the first step goes to the second
    expect(label()).toBe("Pair 1 of 2");
    expect(prev.hasAttribute("disabled")).toBe(true);
    fireEvent.click(next);
    // the innermost even pair is the centre, and the end is a boundary
    expect(label()).toBe("Center pair");
    expect(next.hasAttribute("disabled")).toBe(true);

    fireEvent.click(prev);
    expect(label()).toBe("Pair 1 of 2");
    expect(prev.hasAttribute("disabled")).toBe(true);
  });

  test("the stepper buttons work even while text is selected", async () => {
    // the selection guard belongs to the tap and the swipe; the buttons are
    // the accessible path and must keep working with a selection active
    await renderRouted(<Reader text="A b, b a" />);
    await screen.findByText("Copy text");
    vi.spyOn(window, "getSelection").mockReturnValue({ isCollapsed: false } as Selection);
    const label = () => document.getElementById("reader-step-label")!.textContent;

    fireEvent.click(screen.getByRole("button", { name: "Next pair" }));
    expect(label()).toBe("Center pair");
  });

  test("the pair label counts pairs, excluding a lone center", async () => {
    // "abcba" is two pairs plus a lone center: stepping through the pairs
    // must say "Pair 1 of 2" / "Pair 2 of 2", never "of 3"
    await renderRouted(<Reader text="abcba" />);
    await screen.findByText("Copy text");
    const label = () => document.getElementById("reader-step-label")!.textContent;

    const next = screen.getByRole("button", { name: "Next pair" });
    expect(label()).toBe("Pair 1 of 2");
    fireEvent.click(next);
    expect(label()).toBe("Pair 2 of 2");
    fireEvent.click(next);
    expect(label()).toBe("Center");
  });

  test("offers no stepper when there is no pair to step", async () => {
    // a non-palindrome has no steps; a single-letter palindrome has only a
    // lone-center step, which is not a pair either
    for (const text of ["hello world", "a", "!!!"]) {
      const view = await renderRouted(<Reader text={text} />);
      await screen.findByText("Copy text");

      expect(screen.queryByRole("button", { name: "Next pair" })).toBeNull();
      expect(view.container.querySelector("#reader-step-label")).toBeNull();
      // nor an arc
      expect(view.container.querySelector("[data-mirror-arc]")).toBeNull();
      expect(pivots(view.container)).toHaveLength(0);
      cleanup();
    }
  });

  test("opens on the first pair without taking the focus", async () => {
    const view = await renderRouted(<Reader text="A b, b a" />);
    await screen.findByText("Copy text");

    expect(pivots(view.container)[0]?.textContent).toBe("A");
    expect(mirrors(view.container)[0]?.textContent).toBe("a");
    expect(view.container.querySelector("[data-mirror-arc]")?.getAttribute("aria-hidden")).toBe(
      "true",
    );
    expect(document.activeElement).toBe(document.body);
  });

  test("resets the step and announces the heading when the text changes", async () => {
    const view = await renderRouted(<ChangingReader />);
    await screen.findByText("Copy text");
    fireEvent.click(view.container.querySelector<HTMLElement>('[data-step="1"]')!);
    const before = document.getElementById("reader-step-label");
    expect(before?.textContent).toBe("Center pair");

    fireEvent.click(screen.getByText("swap"));

    // the new text opens on its own first pair, in a new live region: a changed
    // one would announce it
    expect(pivots(view.container)[0]?.textContent).toBe("x");
    const after = document.getElementById("reader-step-label");
    expect(after?.textContent).toBe("Pair 1 of 1");
    expect(after).not.toBe(before);
    expect(document.activeElement?.tagName).toBe("H1");
  });

  test("offers Copy text and Edit this", async () => {
    await renderRouted(<Reader text="A b, b a" />);
    await screen.findByText("Copy text");

    const copy = screen.getByText("Copy text");
    expect(copy.closest("button")?.getAttribute("title")).toBe("Copy text");
    const edit = screen.getByText("Edit this");
    expect(edit.getAttribute("href")).toBe("/#t=A%20b%2C%20b%20a");
    expect(screen.getByText("Make your own").getAttribute("href")).toBe("/");
  });

  test("a library reading leads back to its document instead", async () => {
    await renderRouted(<Reader text="A b, b a" sourceDocId="mine" />);
    await screen.findByText("Copy text");

    expect(screen.getByText("Edit this").getAttribute("href")).toBe("/d/mine");
    expect(screen.queryByText("Make your own")).toBeNull();
  });
});

function ChangingReader() {
  const [text, setText] = useState("A b, b a");
  return (
    <>
      <button type="button" onClick={() => setText("xyx")}>
        swap
      </button>
      <Reader text={text} />
    </>
  );
}

describe("ReaderPage", () => {
  const readyPost = () => {
    vi.mocked(useBlueskyPost).mockReturnValue({
      status: "ready",
      post: makePost(),
      failure: null,
      retry: () => {},
    });
  };

  test("renders the shared palindrome from the hash", async () => {
    await renderRouted(<ReaderPage />, "/p#t=A%20b%2C%20b%20a");

    expect(await screen.findByText("Copy text")).not.toBeNull();
    const reader = document.querySelector('[role="region"]');
    expect(reader?.textContent).toContain("A b, b a");
  });

  test("shows the empty card for a missing, empty or broken hash", async () => {
    const badEntries = ["/p", "/p#t=", "/p#t=%80", "/p#lang=pt"];
    for (const entry of badEntries) {
      await renderRouted(<ReaderPage />, entry);

      expect(await screen.findByText("Nothing shared here")).not.toBeNull();
      expect(screen.getByText(/doesn.t point to a palindrome/)).not.toBeNull();
      expect(screen.getByText("Make your own palindrome").getAttribute("href")).toBe("/");
      cleanup();
    }
  });

  test("the empty card links back home", async () => {
    await renderRouted(<ReaderPage />);

    fireEvent.click(await screen.findByText("Make your own palindrome"));
    await screen.findByText("home page");
  });

  test("a fresh #b= load keeps the browser's focus", async () => {
    readyPost();
    const { container } = await renderRouted(
      <ReaderPage />,
      `/p#b=${encodeURIComponent(BSKY_URI)}`,
    );

    await screen.findByText("Copy text");
    // a reload or an Explore navigation mounts with the fragment already
    // present: no announcement
    expect(document.activeElement).not.toBe(container.querySelector("h1"));
  });

  test("a post opened in-app from the empty card is announced", async () => {
    readyPost();
    const { container } = await renderRouted(<PastingReaderPage />);

    // the empty card owns the page: nothing is announced yet
    await screen.findByRole("heading", { name: "Nothing shared here" });
    expect(document.activeElement).not.toBe(container.querySelector("h1"));

    // the paste form's navigation: same route, new hash
    fireEvent.click(screen.getByRole("button", { name: "open post" }));

    expect(await screen.findByText("Copy text")).not.toBeNull();
    expect(document.activeElement).toBe(container.querySelector("h1"));
  });

  test("a library read has a heading while loading and focuses it when the text arrives", async () => {
    const id = "local-read";
    localStorage.setItem(
      DOCS_INDEX_KEY,
      JSON.stringify({ version: 1, documents: [], lastBackupAt: null }),
    );
    localStorage.setItem(
      docKey(id),
      JSON.stringify({ version: 2, revision: "rev-1", text: "Level", doc: textToDoc("Level") }),
    );

    const { container } = await renderRouted(<ReaderPage />, `/p?doc=${id}`);

    // the loading state owns a real heading instead of an unfocused status
    expect(await screen.findByRole("heading", { name: "Your palindrome" })).not.toBeNull();

    expect(await screen.findByText("Copy text")).not.toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(container.querySelector("h1")));
    localStorage.removeItem(DOCS_INDEX_KEY);
    localStorage.removeItem(docKey(id));
  });
});

// the paste form's navigation, minus the form: one click takes /p to the
// same route with a new #b= hash, the way useOpenPost does
function PastingReaderPage() {
  const openPost = useOpenPost();
  return (
    <>
      <button type="button" onClick={() => openPost(BSKY_URI)}>
        open post
      </button>
      <ReaderPage />
    </>
  );
}

// Reader renders a TanStack Link, so it needs a router context like the
// page does: a memory router with a stub home around the unit under test
async function renderRouted(ui: ReactElement, entry = "/p") {
  const rootRoute = createRootRoute({ component: () => <Outlet /> });
  const homeRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/",
    component: () => <p>home page</p>,
  });
  const pRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/p",
    component: () => ui,
  });
  const view = renderWithRouter({
    routeTree: rootRoute.addChildren([homeRoute, pRoute]),
    initialEntry: entry,
  });
  // RouterProvider resolves its initial location asynchronously and its
  // first paint is empty; callers await their own routed signal
  await Promise.resolve();
  return view;
}
