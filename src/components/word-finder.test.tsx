import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";

import WordFinder from "@/components/word-finder";
import { buildDictionary, loadDictionary } from "@/lib/dictionary";
import type { Dictionary, Language } from "@/lib/dictionary";
import { setUiLanguage } from "@/lib/i18n";
import { PREFS_STORAGE_KEY, readPrefs } from "@/lib/prefs";
import type { WordInsertMode } from "@/lib/word-insert";
import { renderWithQuery } from "@/test/query-client";

// the real loader fetches megabytes; these dictionaries are a handful of
// words, and every other export stays real
vi.mock("@/lib/dictionary", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/dictionary")>()),
  loadDictionary: vi.fn(),
}));

const dictionaries: Partial<Record<Language, Dictionary>> = {
  "pt-br": buildDictionary(["ovo", "amor", "amora", "roma"].join("\n")),
  en: buildDictionary(["hello", "level"].join("\n")),
};

// languages the test wants to fail rather than answer
let failing: Set<Language>;

const onInsertWord = vi.fn();
const onClose = vi.fn();

// the panel as the editor mounts it: whether it is shown at all is the
// editor's finderOpen state, and the insert mode is whatever the editor's
// state says a click would do
const renderPanel = ({
  open = true,
  insertMode = "caret",
}: { open?: boolean; insertMode?: WordInsertMode } = {}) =>
  renderWithQuery(
    <WordFinder
      open={open}
      onClose={onClose}
      onInsertWord={onInsertWord}
      insertMode={insertMode}
    />,
  );

// the panel with its dictionary loaded; an empty search shows no list, so
// "loaded" is the loading line going away rather than results appearing
const openLoaded = async () => {
  renderPanel();
  await waitFor(() => expect(screen.queryByText("loading dictionary…")).toBeNull());
};

const type = (query: string) =>
  fireEvent.change(screen.getByLabelText("search words"), {
    target: { value: query },
  });

const languageSelect = () => screen.getByLabelText<HTMLSelectElement>("dictionary language");

const chooseLanguage = (language: Language) =>
  fireEvent.change(languageSelect(), { target: { value: language } });

const rowText = () => screen.queryAllByRole("listitem").map((row) => row.textContent);

// happy-dom's global stub reports every target as visible; this one is the
// below-the-fold phone case the preload gate exists for
class OffscreenIntersectionObserver implements IntersectionObserver {
  readonly root: Element | Document | null = null;
  readonly rootMargin: string = "0px";
  readonly scrollMargin: string = "0px";
  readonly thresholds: ReadonlyArray<number> = [];

  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

beforeEach(() => {
  localStorage.clear();
  // the finder defaults to the UI language until a dictionary is chosen;
  // these pt-br expectations pin the choice explicitly
  localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify({ lang: "pt-br", langChosen: true }));
  failing = new Set();
  onInsertWord.mockReset();
  onClose.mockReset();
  vi.mocked(loadDictionary).mockReset();
  vi.mocked(loadDictionary).mockImplementation(async (language) => {
    if (failing.has(language)) throw new Error(`cannot load ${language}`);
    const dictionary = dictionaries[language];
    if (!dictionary) throw new Error(`no test dictionary for ${language}`);
    return dictionary;
  });
});

afterEach(() => {
  Object.defineProperty(navigator, "connection", { value: undefined, configurable: true });
  setUiLanguage("en");
});

describe("WordFinder", () => {
  test("renders nothing while closed, and loads nothing", () => {
    renderPanel({ open: false });

    expect(screen.queryByLabelText("search words")).toBeNull();
    expect(loadDictionary).not.toHaveBeenCalled();
  });

  test("an off-screen panel waits for the user before loading", async () => {
    vi.stubGlobal("IntersectionObserver", OffscreenIntersectionObserver);
    renderPanel();

    expect(screen.getByLabelText("search words")).toBeTruthy();
    expect(loadDictionary).not.toHaveBeenCalled();

    type("ovo");
    await waitFor(() =>
      expect(loadDictionary).toHaveBeenCalledWith("pt-br", expect.any(AbortSignal)),
    );
  });

  test("Save-Data skips the preload until the finder is used", async () => {
    Object.defineProperty(navigator, "connection", {
      value: { saveData: true },
      configurable: true,
    });
    renderPanel();

    expect(loadDictionary).not.toHaveBeenCalled();
    // the rail is not blank before the first use: it invites one, as a live
    // region so the state is announced
    expect(screen.getByRole("status").textContent).toBe("Type a word to load the dictionary.");

    type("ovo");
    await waitFor(() =>
      expect(loadDictionary).toHaveBeenCalledWith("pt-br", expect.any(AbortSignal)),
    );
  });

  test("picking an example searches it and moves focus to the search", async () => {
    await openLoaded();
    const example = screen.getByRole("button", { name: "ovo" });
    example.focus();
    fireEvent.click(example);

    const search = screen.getByLabelText<HTMLInputElement>("search words");
    expect(search.value).toBe("ovo");
    expect(document.activeElement).toBe(search);
    // the examples leave once the search has run
    await waitFor(() => expect(screen.queryByRole("button", { name: "amor" })).toBeNull());
  });

  test("the ✕ in the header asks the editor to close the panel", () => {
    renderPanel();

    fireEvent.click(screen.getByRole("button", { name: "Close word finder" }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test("a search reports its matches, and says so when there are none", async () => {
    await openLoaded();

    type("ovo");
    // the results header counts every match, not just the rendered rows,
    // and the count is a live region
    const count = await screen.findByText("Mirror · 1 result");
    expect(count.getAttribute("role")).toBe("status");

    type("zz");
    expect(await screen.findByText("No matches")).toBeTruthy();
    expect(screen.queryByLabelText("results")).toBeNull();
  });

  test("a loaded dictionary with an empty search invites typing", async () => {
    await openLoaded();

    expect(screen.getByRole("status").textContent).toBe("Type to search…");

    type("ovo");
    expect(await screen.findByText("Mirror · 1 result")).toBeTruthy();
    expect(screen.queryByText("Type to search…")).toBeNull();
  });

  test("a failed load reports the error and keeps no results on screen", async () => {
    renderPanel();
    type("ovo");
    expect(await screen.findByText("Mirror · 1 result")).toBeTruthy();

    failing.add("en");
    chooseLanguage("en");

    expect(await screen.findByText(/failed to load dictionary/)).toBeTruthy();
    // the previous language's words must not linger under the error
    expect(screen.queryByLabelText("results")).toBeNull();
  });

  test("retrying a failed language recovers", async () => {
    failing.add("pt-br");
    renderPanel();
    await screen.findByText(/failed to load dictionary/);

    failing.delete("pt-br");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => expect(screen.queryByText(/failed to load dictionary/)).toBeNull());
    type("ovo");
    expect(await screen.findByText("Mirror · 1 result")).toBeTruthy();
  });

  test("the match position picks where the letters have to appear", async () => {
    await openLoaded();

    // of "amor" and "amora", neither starts with "mor", one ends with it
    // and both contain it
    type("mor");
    expect(await screen.findByText("No matches")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "ends with" }));
    expect(await screen.findByText("Mirror · 1 result")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "contains" }));
    expect(await screen.findByText("Mirror · 2 results")).toBeTruthy();
  });

  test("the chosen language is remembered for the next visit", async () => {
    const { unmount } = renderPanel();
    chooseLanguage("en");
    await waitFor(() => expect(loadDictionary).toHaveBeenCalledWith("en", expect.any(AbortSignal)));

    expect(readPrefs(localStorage).lang).toBe("en");
    expect(readPrefs(localStorage).langChosen).toBe(true);

    unmount();
    renderPanel();
    expect(languageSelect().value).toBe("en");
  });

  test("switching language drops the previous dictionary instead of stacking it", async () => {
    await openLoaded();

    chooseLanguage("en");
    await waitFor(() => expect(loadDictionary).toHaveBeenCalledWith("en", expect.any(AbortSignal)));
    await waitFor(() => expect(screen.queryByText("loading dictionary…")).toBeNull());

    // pt-br was evicted, so going back has to load it again
    chooseLanguage("pt-br");
    await waitFor(() =>
      expect(loadDictionary).toHaveBeenCalledWith("pt-br", expect.any(AbortSignal)),
    );
    expect(vi.mocked(loadDictionary).mock.calls.filter(([code]) => code === "pt-br")).toHaveLength(
      2,
    );
  });

  test("without a chosen language the finder follows the UI language", async () => {
    localStorage.clear();
    setUiLanguage("en");
    renderPanel();

    expect(languageSelect().value).toBe("en");
    await waitFor(() => expect(loadDictionary).toHaveBeenCalledWith("en", expect.any(AbortSignal)));
  });

  test("unreadable stored prefs fall back to the UI language", async () => {
    localStorage.setItem(PREFS_STORAGE_KEY, "{ not json");
    renderPanel();

    expect(languageSelect().value).toBe("en");
    await waitFor(() => expect(loadDictionary).toHaveBeenCalledWith("en", expect.any(AbortSignal)));
  });

  test("the panel says what clicking a word will do", async () => {
    const { unmount } = renderPanel({ insertMode: "mirrored" });
    expect(screen.getByText(/insert it at the cursor\. It also appears mirrored/)).toBeTruthy();
    expect(screen.getByRole("group", { name: "Search by" })).not.toBeNull();
    unmount();

    renderPanel({ insertMode: "paused" });
    expect(screen.getByText(/Mirror editing returns/)).toBeTruthy();
  });

  // Rows come from a virtualizer, which measures its scroll container:
  // happy-dom has no layout, so the container is 0px tall and no row is
  // ever in view. Row rendering is covered directly in
  // word-finder-results.test.tsx, and in the Playwright suite.
  test("renders no rows without layout", async () => {
    renderPanel();
    type("ovo");
    await screen.findByText("Mirror · 1 result");

    expect(rowText()).toEqual([]);
  });
});
