import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import type { RefObject } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";

import Editor from "@/components/editor";
import type { FinderHandle } from "@/components/editor";
import type { AttachedChallenge } from "@/lib/challenge";
import { DOCS_INDEX_KEY, docKey } from "@/lib/documents";
import type { DocumentSession } from "@/lib/editor-session";
import { readPrefs } from "@/lib/prefs";
import { textToDoc } from "@/lib/share-link";
import { renderWithQuery } from "@/test/query-client";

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
const makeSession = (overrides: Partial<DocumentSession> = {}): DocumentSession => ({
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

const renderEditor = (
  session: DocumentSession,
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

    expect((await screen.findByRole("status")).textContent).toBe("Not a palindrome");
  });

  test("the share control stays disabled until the text is a palindrome", async () => {
    renderEditor(makeSession({ content: textToDoc("A b, c a") }));

    const share = await screen.findByRole("button", { name: "Share" });
    expect((share as HTMLButtonElement).disabled).toBe(true);
    expect(share.getAttribute("title")).toBe("The text isn’t a palindrome yet");
  });

  test("toggling mirror editing flips the switch and writes the pref once", async () => {
    const session = makeSession();
    renderEditor(session);

    const toggle = await screen.findByRole("button", { name: "Mirror editing" });
    expect(toggle.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(toggle);

    await waitFor(() => expect(readPrefs(localStorage).mirrorEnabled).toBe(true));
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
  });

  test("the mirror hint turns mirror editing on once and marks itself seen", async () => {
    renderEditor(makeSession());

    expect(await screen.findByRole("note")).not.toBeNull();
    const message = screen.getByText("Turn on mirror editing to write both sides at once.");
    const enable = screen.getByRole("button", { name: "Turn on" });
    expect(enable.getAttribute("aria-describedby")).toBe(message.id);
    expect(screen.getByRole("button", { name: "Dismiss" }).getAttribute("aria-describedby")).toBe(
      message.id,
    );
    fireEvent.click(enable);

    await waitFor(() => {
      const prefs = readPrefs(localStorage);
      expect(prefs.mirrorEnabled).toBe(true);
      expect(prefs.mirrorHintSeen).toBe(true);
    });
    expect(screen.queryByRole("note")).toBeNull();
    expect(
      screen.getByRole("button", { name: "Mirror editing" }).getAttribute("aria-pressed"),
    ).toBe("true");
  });

  test("dismissing the mirror hint remembers the choice", async () => {
    renderEditor(makeSession());

    fireEvent.click(await screen.findByRole("button", { name: "Dismiss" }));

    expect(screen.queryByRole("note")).toBeNull();
    expect(readPrefs(localStorage).mirrorHintSeen).toBe(true);
  });

  test("a document past the share cap can still be saved", async () => {
    const long = "a".repeat(2001);
    localStorage.setItem(
      docKey("test-doc"),
      JSON.stringify({ version: 2, revision: "rev-long", text: long, doc: textToDoc(long) }),
    );
    renderEditor(makeSession({ content: textToDoc(long) }));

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

    const saved = await screen.findByRole("button", { name: "Saved" });
    expect(saved.getAttribute("aria-pressed")).toBe("true");
    expect(saved.getAttribute("title")).toBe("Remove from your library");

    fireEvent.click(saved);

    expect(await screen.findByRole("button", { name: "Save" })).not.toBeNull();
    expect(screen.getByText(/Removed from your library/)).not.toBeNull();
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
});
