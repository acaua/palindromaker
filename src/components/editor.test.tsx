import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { RefObject } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";

import { AppEnvironmentProvider } from "@/components/app-environment-context";
import Editor from "@/components/editor";
import type { FinderHandle } from "@/components/editor";
import { openAppEnvironment } from "@/lib/app-environment";
import type { AttachedChallenge } from "@/lib/challenge";
import { markForkNotice } from "@/lib/fork-notice";
import { localBackend } from "@/lib/content-backend";
import { DOCS_INDEX_KEY, docKey } from "@/lib/documents";
import { versionsKey } from "@/lib/versions";
import type { SessionSeed } from "@/lib/editor-session";
import { readPrefs } from "@/lib/prefs";
import { SAMPLE_CONTENT } from "@/lib/sample";
import { textToDoc } from "@/lib/share-link";
import {
  createTestQueryClient,
  renderWithQuery,
  TestQueryClientProvider,
} from "@/test/query-client";

// the real loader fetches megabytes; the panel only needs it to settle
vi.mock("@/lib/dictionary", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/dictionary")>();
  return (await import("@/test/dictionary-mock")).withTestDictionary(actual);
});

afterEach(cleanup);

beforeEach(() => {
  localStorage.clear();
});

// the editor is seeded from one resolved session and one finder handle — the
// two props the page hands it; writes go through the shared prefs store
const makeSession = (overrides: Partial<SessionSeed> = {}): SessionSeed => ({
  docId: "test-doc",
  content: textToDoc("A b, b a"),
  text: "A b, b a",
  revision: "rev-1",
  mirrorEnabled: false,
  finderOpen: false,
  starred: false,
  indexed: true,
  ...overrides,
});

const makeFinder = (open = false): FinderHandle => ({
  open,
  toggle: vi.fn(),
  close: vi.fn(),
  triggerRef: { current: null } as RefObject<HTMLButtonElement | null>,
});

const openMore = async () => fireEvent.click(await screen.findByRole("button", { name: "More" }));

const renderEditor = (
  session: SessionSeed,
  challenge: AttachedChallenge | null = null,
  finder = makeFinder(),
) => {
  renderWithQuery(<Editor session={session} finder={finder} challenge={challenge} />);
  return finder;
};

describe("Editor", () => {
  test("renders the seeded document in the labelled textbox", async () => {
    renderEditor(makeSession());

    const textbox = await screen.findByRole("textbox", { name: "Palindrome editor" });
    expect(textbox.textContent).toContain("A b, b a");
  });

  test("focuses the editor on mount with a fine pointer", async () => {
    const original = window.matchMedia;
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: (query: string) => ({
        matches: query === "(pointer: fine)",
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      }),
    });
    try {
      renderEditor(makeSession());
      const textbox = await screen.findByRole("textbox", { name: "Palindrome editor" });
      await waitFor(() => expect(document.activeElement).toBe(textbox));
    } finally {
      Object.defineProperty(window, "matchMedia", {
        configurable: true,
        writable: true,
        value: original,
      });
    }
  });

  test("does not focus the editor on mount with a coarse pointer", async () => {
    const original = window.matchMedia;
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      }),
    });
    try {
      renderEditor(makeSession());
      const textbox = await screen.findByRole("textbox", { name: "Palindrome editor" });
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(document.activeElement).not.toBe(textbox);
    } finally {
      Object.defineProperty(window, "matchMedia", {
        configurable: true,
        writable: true,
        value: original,
      });
    }
  });

  test("the legend explains only the colors on screen", async () => {
    renderEditor(makeSession());
    expect(await screen.findByText("center of the palindrome")).not.toBeNull();
    expect(screen.queryByText("still to match")).toBeNull();

    cleanup();
    renderEditor(makeSession({ content: textToDoc("hello world") }));
    expect(await screen.findByText("still to match")).not.toBeNull();
    expect(screen.queryByText("center of the palindrome")).toBeNull();
  });

  test("the footer reports a palindrome", async () => {
    renderEditor(makeSession({ content: textToDoc("A b, b a") }));

    expect((await screen.findByRole("status")).textContent).toBe("Palindrome");
  });

  test("recognizes an astral-letter palindrome", async () => {
    renderEditor(makeSession({ content: textToDoc("𐐀𐐀"), text: "𐐀𐐀" }));

    expect((await screen.findByRole("status")).textContent).toBe("Palindrome");
  });

  test("the footer reports a non-palindrome", async () => {
    renderEditor(makeSession({ content: textToDoc("A b, c a") }));

    // the count is visible; the live region only announces the state
    expect(await screen.findByText("1 letter left to match")).not.toBeNull();
    expect(screen.getByRole("status").textContent).toBe("Not a palindrome yet");
  });

  test("a blank new document offers an example, and Undo clears it", async () => {
    renderEditor(makeSession({ content: textToDoc(""), text: "", indexed: false }));

    fireEvent.click(await screen.findByRole("button", { name: "Try an example" }));

    const textbox = screen.getByRole("textbox", { name: "Palindrome editor" });
    await waitFor(() => expect(textbox.textContent).toBe(SAMPLE_CONTENT));
    expect(screen.queryByRole("button", { name: "Try an example" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(textbox.textContent).toBe(""));
  });

  test("breaking the example does not offer it back", async () => {
    localStorage.setItem(
      versionsKey("test-doc"),
      JSON.stringify({
        version: 1,
        entries: [
          {
            id: "sample",
            text: SAMPLE_CONTENT,
            at: new Date(2026, 8, 8, 10, 42).toISOString(),
            kind: "auto",
            palindromic: true,
          },
        ],
      }),
    );
    renderEditor(makeSession({ content: textToDoc(SAMPLE_CONTENT), text: SAMPLE_CONTENT }));
    const textbox = await screen.findByRole("textbox", { name: "Palindrome editor" });
    textbox.focus();
    fireEvent.paste(textbox, { clipboardData: { getData: () => "x" } });

    expect(await screen.findByText(/left to match/)).not.toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByText(/That was a palindrome/)).toBeNull();
  });

  test("the share control stays disabled until the text is a palindrome", async () => {
    renderEditor(makeSession({ content: textToDoc("A b, c a") }));

    const share = await screen.findByRole("button", { name: "Share" });
    expect((share as HTMLButtonElement).disabled).toBe(true);
    expect(share.getAttribute("title")).toBe("The text isn’t a palindrome yet");
  });

  test("choosing a writing mode explains it and remembers it", async () => {
    renderEditor(makeSession());

    const mirror = await screen.findByRole("button", { name: "Mirror as I type" });
    const free = screen.getByRole("button", { name: "Write freely" });
    expect(free.getAttribute("aria-pressed")).toBe("true");
    // the selected mode is not a toggle: clicking it again changes nothing
    fireEvent.click(free);
    expect(free.getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(mirror);

    await waitFor(() => expect(mirror.getAttribute("aria-pressed")).toBe("true"));
    expect(free.getAttribute("aria-pressed")).toBe("false");
    expect(readPrefs(localStorage).mirrorEnabled).toBe(true);
    expect(screen.getByText(/also appears on the other side/)).not.toBeNull();

    fireEvent.click(free);
    await waitFor(() => expect(readPrefs(localStorage).mirrorEnabled).toBe(false));
  });

  test("mirror mode says when it is waiting for the text to match", async () => {
    renderEditor(makeSession({ content: textToDoc("abc"), mirrorEnabled: true }));

    expect(await screen.findByText(/Mirroring waits/)).not.toBeNull();
  });

  test("a document past the share cap can still be saved", async () => {
    const long = "a".repeat(2001);
    localStorage.setItem(
      docKey("test-doc"),
      JSON.stringify({ version: 2, revision: "rev-long", text: long, doc: textToDoc(long) }),
    );
    renderEditor(makeSession({ content: textToDoc(long) }));

    await openMore();
    const save = await screen.findByRole("button", { name: "Save" });
    expect(save.getAttribute("disabled")).toBeNull();
    fireEvent.click(save);

    await waitFor(() => {
      const index = JSON.parse(localStorage.getItem(DOCS_INDEX_KEY) ?? "{}") as {
        documents: Array<{ id: string; starred: boolean }>;
      };
      expect(index.documents[0]).toMatchObject({ id: "test-doc", starred: true });
    });
  });

  test("a saved document can be removed from the collection", async () => {
    localStorage.setItem(
      DOCS_INDEX_KEY,
      JSON.stringify({
        version: 1,
        documents: [
          {
            id: "test-doc",
            title: null,
            preview: "A b, b a",
            isPalindrome: true,
            letterCount: 5,
            textLength: 8,
            createdAt: "2026-12-07T10:00:00.000Z",
            updatedAt: "2026-12-07T10:00:00.000Z",
            starred: true,
            versionCount: 0,
            versionBytes: 0,
          },
        ],
        lastBackupAt: null,
      }),
    );
    renderEditor(makeSession({ starred: true }));

    await openMore();
    const saved = await screen.findByRole("button", { name: "Saved" });
    expect(saved.getAttribute("aria-pressed")).toBe("true");
    expect(saved.getAttribute("title")).toBe("Remove from your library (kept versions stay)");

    fireEvent.click(saved);

    expect(await screen.findByText(/Removed from your library/)).not.toBeNull();
    await openMore();
    expect(screen.getByRole("button", { name: "Save" })).not.toBeNull();
    await waitFor(() => {
      const index = JSON.parse(localStorage.getItem(DOCS_INDEX_KEY) ?? "{}") as {
        documents: Array<{ id: string; starred: boolean }>;
      };
      expect(index.documents[0]).toMatchObject({ id: "test-doc", starred: false });
    });
  });

  test("the save shortcut does not index an empty document", async () => {
    renderEditor(makeSession({ content: textToDoc("") }));

    const textbox = await screen.findByRole("textbox", { name: "Palindrome editor" });
    textbox.focus();
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });

    expect(localStorage.getItem(DOCS_INDEX_KEY)).toBeNull();
  });

  test("the finder trigger asks the page to toggle the panel", async () => {
    const finder = renderEditor(makeSession());

    fireEvent.click(await screen.findByRole("button", { name: "Find words" }));

    expect(finder.toggle).toHaveBeenCalledTimes(1);
  });

  test("a challenge banner reports the prompt and records today's completion once", async () => {
    const attached: AttachedChallenge = {
      challenge: {
        id: "test-starts",
        kind: "starts",
        title: "Write a palindrome that starts with the letter “a”.",
        word: "a",
      },
      counts: true,
      today: "2026-12-08",
    };
    renderEditor(makeSession({ content: textToDoc("A b, b a") }), attached);

    expect(await screen.findByText("Today’s challenge")).not.toBeNull();
    expect(screen.getByText("Write a palindrome that starts with the letter “a”.")).not.toBeNull();
    expect(await screen.findByText("Challenge complete — streak 1")).not.toBeNull();

    const stored = JSON.parse(localStorage.getItem("palindromaker:challenge:v1") ?? "{}") as {
      days?: string[];
      completed?: { day?: string; id?: string };
    };
    expect(stored.days).toEqual(["2026-12-08"]);
    expect(stored.completed).toEqual({ day: "2026-12-08", id: "test-starts" });
  });

  test("a practice challenge never writes to the streak", async () => {
    const attached: AttachedChallenge = {
      challenge: {
        id: "test-starts",
        kind: "starts",
        title: "Write a palindrome that starts with the letter “a”.",
        word: "a",
      },
      counts: false,
      today: "2026-12-08",
    };
    renderEditor(makeSession({ content: textToDoc("A b, b a") }), attached);

    expect(await screen.findByText("Practice complete — nice work.")).not.toBeNull();
    expect(localStorage.getItem("palindromaker:challenge:v1")).toBeNull();
  });

  test("breaking a palindrome offers the newest palindromic version and restores it", async () => {
    const at = new Date(2026, 8, 8, 10, 42).toISOString();
    localStorage.setItem(
      versionsKey("test-doc"),
      JSON.stringify({
        version: 1,
        entries: [
          {
            id: "pal",
            text: "A b, b a",
            at,
            kind: "auto",
            palindromic: true,
          },
        ],
      }),
    );
    renderEditor(makeSession({ content: textToDoc("A b, b a") }));
    const textbox = await screen.findByRole("textbox", { name: "Palindrome editor" });
    textbox.focus();
    fireEvent.paste(textbox, { clipboardData: { getData: () => "x" } });

    expect(await screen.findByText(/That was a palindrome/)).not.toBeNull();
    expect(screen.getByText(/10:42/)).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Restore" }));

    await waitFor(() => expect(textbox.textContent).toBe("A b, b a"));
    expect(screen.queryByText(/That was a palindrome/)).toBeNull();
  });

  test("dismissing the palindrome restore strip hides it until the next break", async () => {
    localStorage.setItem(
      versionsKey("test-doc"),
      JSON.stringify({
        version: 1,
        entries: [
          {
            id: "pal",
            text: "A b, b a",
            at: new Date(2026, 8, 8, 10, 42).toISOString(),
            kind: "auto",
            palindromic: true,
          },
        ],
      }),
    );
    renderEditor(makeSession({ content: textToDoc("A b, b a") }));
    const textbox = await screen.findByRole("textbox", { name: "Palindrome editor" });
    textbox.focus();
    fireEvent.paste(textbox, { clipboardData: { getData: () => "x" } });

    expect(await screen.findByText(/That was a palindrome/)).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));

    expect(screen.queryByText(/That was a palindrome/)).toBeNull();
  });

  test("the restore strip refuses to restore when the current text cannot be kept", async () => {
    localStorage.setItem(
      versionsKey("test-doc"),
      JSON.stringify({
        version: 1,
        entries: [
          {
            id: "pal",
            text: "A b, b a",
            at: new Date(2026, 8, 8, 10, 42).toISOString(),
            kind: "auto",
            palindromic: true,
          },
        ],
      }),
    );
    const environment = openAppEnvironment({
      backend: { ...localBackend(localStorage), writeVersions: async () => false },
    });
    render(
      <AppEnvironmentProvider environment={environment}>
        <TestQueryClientProvider client={createTestQueryClient()}>
          <Editor session={makeSession({ content: textToDoc("A b, b a") })} finder={makeFinder()} />
        </TestQueryClientProvider>
      </AppEnvironmentProvider>,
    );
    const textbox = await screen.findByRole("textbox", { name: "Palindrome editor" });
    textbox.focus();
    fireEvent.paste(textbox, { clipboardData: { getData: () => "x" } });

    await screen.findByText(/That was a palindrome/);
    fireEvent.click(screen.getByRole("button", { name: "Restore" }));

    // the failed snapshot raises the at-risk strip, which outranks the offer;
    // the text is not replaced without a copy
    expect(
      await screen.findByText(/The text is kept, but this version couldn’t be added to history/),
    ).not.toBeNull();
    expect(textbox.textContent).toContain("x");
    expect(screen.queryByText(/That was a palindrome/)).toBeNull();
  });

  test("a challenge banner names the rule still missing", async () => {
    const attached: AttachedChallenge = {
      challenge: {
        id: "test-starts",
        kind: "starts",
        title: "Write a palindrome that starts with the letter “a”.",
        word: "a",
      },
      counts: true,
      today: "2026-12-08",
    };
    renderEditor(makeSession({ content: textToDoc("A b, c a") }), attached);

    expect(await screen.findByText("Not a palindrome yet.")).not.toBeNull();
  });

  test("the save shortcut saves while the editor is focused and ignores other chords", async () => {
    localStorage.setItem(
      docKey("test-doc"),
      JSON.stringify({
        version: 2,
        revision: "rev-1",
        text: "A b, b a",
        doc: textToDoc("A b, b a"),
      }),
    );
    renderEditor(makeSession());
    const textbox = await screen.findByRole("textbox", { name: "Palindrome editor" });

    // not focused in the editor: the shortcut does nothing
    fireEvent.keyDown(window, { key: "s", metaKey: true });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(localStorage.getItem(DOCS_INDEX_KEY)).toBeNull();

    textbox.focus();
    expect(document.activeElement).toBe(textbox);
    // alt or another key is not the save chord
    fireEvent.keyDown(window, { key: "s", metaKey: true, altKey: true });
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(localStorage.getItem(DOCS_INDEX_KEY)).toBeNull();

    fireEvent.keyDown(window, { key: "s", ctrlKey: true });

    await waitFor(() => expect(localStorage.getItem(DOCS_INDEX_KEY)).not.toBeNull());
    expect(await screen.findByText(/^Saved to your library/)).not.toBeNull();
  });

  test("a typed title is kept on commit and hides the tagline", async () => {
    renderEditor(makeSession());
    const input = (await screen.findByLabelText("Document title")) as HTMLInputElement;
    expect(screen.getByText(/Write a phrase and see where its letters mirror/)).not.toBeNull();

    fireEvent.change(input, { target: { value: "Morning mirror" } });
    expect(input.value).toBe("Morning mirror");

    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => {
      const index = JSON.parse(localStorage.getItem(DOCS_INDEX_KEY) ?? "{}") as {
        documents?: Array<{ id: string; title: string | null }>;
      };
      expect(index.documents?.find((entry) => entry.id === "test-doc")?.title).toBe(
        "Morning mirror",
      );
    });
    expect(screen.queryByText(/Write a phrase and see where its letters mirror/)).toBeNull();
  });

  test("the restore strip clears once the text reads the same both ways again", async () => {
    localStorage.setItem(
      versionsKey("test-doc"),
      JSON.stringify({
        version: 1,
        entries: [
          {
            id: "pal",
            text: "A b, b a",
            at: new Date(2026, 8, 8, 10, 42).toISOString(),
            kind: "auto",
            palindromic: true,
          },
        ],
      }),
    );
    renderEditor(makeSession({ content: textToDoc("A b, b a") }));
    const textbox = await screen.findByRole("textbox", { name: "Palindrome editor" });
    textbox.focus();
    fireEvent.paste(textbox, { clipboardData: { getData: () => "x" } });
    await screen.findByText(/That was a palindrome/);

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));

    await waitFor(() => expect(textbox.textContent).toBe("A b, b a"));
    expect(screen.queryByText(/That was a palindrome/)).toBeNull();
  });

  test("a fork notice is shown on the copy it created and can be dismissed", async () => {
    markForkNotice("test-doc");
    renderEditor(makeSession({ content: textToDoc("A b, b a") }));

    expect(await screen.findByText(/saved as a separate copy/)).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByText(/saved as a separate copy/)).toBeNull();
  });

  test("a failed autosave raises the at-risk strip with a way to copy the text", async () => {
    const environment = openAppEnvironment({
      backend: { ...localBackend(localStorage), writeDoc: async () => "failed" as const },
    });
    render(
      <AppEnvironmentProvider environment={environment}>
        <TestQueryClientProvider client={createTestQueryClient()}>
          <Editor session={makeSession({ content: textToDoc("A b, b a") })} finder={makeFinder()} />
        </TestQueryClientProvider>
      </AppEnvironmentProvider>,
    );
    const textbox = await screen.findByRole("textbox", { name: "Palindrome editor" });
    textbox.focus();
    fireEvent.paste(textbox, { clipboardData: { getData: () => "x" } });

    expect(
      await screen.findByText(
        "Couldn’t keep your work in this browser. Your latest changes may be lost.",
        {},
        { timeout: 2500 },
      ),
    ).not.toBeNull();
    expect(screen.getByRole("button", { name: "Copy my text" })).not.toBeNull();
  });
});
