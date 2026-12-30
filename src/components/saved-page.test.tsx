import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { Outlet, createRootRoute, createRoute, useRouterState } from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";

vi.mock("@/lib/download", () => ({ downloadBlob: vi.fn() }));

import SavedPage from "@/components/saved-page";
import { openAppEnvironment } from "@/lib/app-environment";
import { DOCS_INDEX_KEY, docKey, previewOf } from "@/lib/documents";
import type { DocumentMeta } from "@/lib/documents";
import { buildBackup, serializeBackup } from "@/lib/backup";
import { downloadBlob } from "@/lib/download";
import { letterCountOf, readsBothWays } from "@/lib/letters";
import { textToDoc } from "@/lib/share-link";
import type { Presence } from "@/lib/tab-presence";
import { versionsKey } from "@/lib/versions";
import { cardLink } from "@/test/card-link";
import { fakePresence } from "@/test/presence";
import { renderWithRouter } from "@/test/render-with-router";

const AT = "2026-12-01T10:00:00.000Z";
const LATER = "2026-12-02T10:00:00.000Z";

const meta = (id: string, text: string, overrides: Partial<DocumentMeta> = {}): DocumentMeta => ({
  id,
  title: null,
  preview: previewOf(text),
  isPalindrome: readsBothWays(text),
  letterCount: letterCountOf(text),
  textLength: text.length,
  createdAt: AT,
  updatedAt: AT,
  starred: false,
  versionCount: 0,
  versionBytes: 0,
  ...overrides,
});

const seed = (
  documents: DocumentMeta[],
  texts: Record<string, string>,
  lastBackupAt: string | null = null,
) => {
  localStorage.setItem(DOCS_INDEX_KEY, JSON.stringify({ version: 1, documents, lastBackupAt }));
  for (const [id, text] of Object.entries(texts)) {
    localStorage.setItem(
      docKey(id),
      JSON.stringify({ version: 2, revision: `rev-${id}`, text, doc: textToDoc(text) }),
    );
  }
};

const ReaderProbe = () => {
  const hash = useRouterState({ select: ({ location }) => location.hash });
  const search = useRouterState({ select: ({ location }) => location.searchStr });
  return <p data-testid="reader-hash">{`${hash}${search}`}</p>;
};

const DocProbe = () => {
  const hash = useRouterState({ select: ({ location }) => location.pathname });
  return <p data-testid="doc-path">{hash}</p>;
};

// Read, New window and Delete are behind each card's ⋯
const openActions = (title: string) =>
  fireEvent.click(screen.getByRole("button", { name: `Actions for “${title}”` }));

const deleteDocument = (title: string) => {
  openActions(title);
  fireEvent.click(screen.getByRole("button", { name: `Delete “${title}”` }));
};

async function renderLibrary(presence?: Presence) {
  const rootRoute = createRootRoute({ component: () => <Outlet /> });
  const savedRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/saved",
    component: SavedPage,
  });
  const homeRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/",
    component: () => null,
  });
  const docRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/d/$id",
    component: DocProbe,
  });
  const readerRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/p",
    component: ReaderProbe,
  });
  const view = renderWithRouter({
    routeTree: rootRoute.addChildren([savedRoute, homeRoute, docRoute, readerRoute]),
    initialEntry: "/saved",
    ...(presence ? { environment: openAppEnvironment({ presence }) } : {}),
  });
  await screen.findByRole("heading", { name: "Library" });
  return view;
}

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

afterEach(cleanup);

describe("the library", () => {
  test("an empty library explains where documents come from", async () => {
    await renderLibrary();

    expect(screen.getByText(/No documents yet/)).not.toBeNull();
    // no meaningless "Back up" control before there is anything to back up,
    // but starting and restoring another library are both one click away
    expect(screen.queryByRole("button", { name: "Back up" })).toBeNull();
    expect(screen.getByRole("button", { name: "New palindrome" })).not.toBeNull();
    expect(screen.getByRole("button", { name: "Import" })).not.toBeNull();
  });

  test("explains that everything is saved on its own", async () => {
    seed([meta("one", "Level")], { one: "Level" });
    await renderLibrary();

    expect(screen.getByText(/Everything you write is saved here automatically/)).not.toBeNull();
  });

  test("keeps Import beside Back up, after the documents", async () => {
    seed([meta("one", "Level", { starred: true })], { one: "Level" });
    await renderLibrary();

    const document = cardLink("Level")!;
    const backUp = screen.getByRole("button", { name: "Back up" });
    expect(
      document.compareDocumentPosition(backUp) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    // it opens the same dialog as the empty library's button
    const imports = within(screen.getByRole("region", { name: "Back up" })).getAllByRole("button", {
      name: "Import",
    });
    expect(imports).toHaveLength(1);
    fireEvent.click(imports[0]!);
    expect(screen.getByRole("dialog")).not.toBeNull();
  });

  test("offers new-window actions for a blank document and for each row", async () => {
    seed([meta("one", "Level", { starred: true })], { one: "Level" });
    await renderLibrary();

    const blank = screen.getByRole("link", { name: "New window" });
    expect(blank.getAttribute("href")).toBe("/");
    expect(blank.getAttribute("target")).toBe("_blank");

    expect(screen.queryByRole("link", { name: "Open “Level” in a new window" })).toBeNull();
    openActions("Level");
    const row = screen.getByRole("link", { name: "Open “Level” in a new window" });
    expect(row.getAttribute("href")).toBe("/d/one");
    expect(row.getAttribute("target")).toBe("_blank");
  });

  test("lists every document newest first, favorite or not", async () => {
    seed(
      [
        meta("one", "Level", { title: "My level", starred: true, versionCount: 2 }),
        meta("two", "spoon", { updatedAt: LATER }),
      ],
      { one: "Level", two: "spoon" },
    );
    await renderLibrary();

    expect(screen.getByRole("button", { name: "All" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("2 documents")).not.toBeNull();
    const first = cardLink("spoon")!;
    const second = screen.getByRole("link", { name: "My level" });
    expect(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(second.getAttribute("href")).toBe("/d/one");
    // the title sits above the text, which is what the card is about
    const card = within(second.closest("li")!);
    expect(second.nextElementSibling?.textContent).toBe("Level");
    expect(card.getByText("Palindrome")).not.toBeNull();
    expect(screen.getByText("2 versions")).not.toBeNull();
  });

  test("shows a palindrome in its inks and says what an unfinished text lacks", async () => {
    const draft = "guitar ".repeat(30);
    seed([meta("one", "Noon"), meta("two", "was it a rat"), meta("three", draft)], {
      one: "Noon",
      two: "was it a rat",
      three: draft,
    });
    await renderLibrary();

    const finished = cardLink("Noon")!;
    expect(finished.querySelector(".letter-center-first")?.textContent).toBe("o");
    expect(finished.querySelector(".letter-open")).toBeNull();
    const unfinished = cardLink("was it a rat")!;
    expect(unfinished.querySelector(".letter-open")).not.toBeNull();
    expect(screen.getByText("4 letters left to match")).not.toBeNull();
    // too long for the index to count what is missing
    expect(screen.getByText("Not a palindrome yet")).not.toBeNull();
  });

  test("a palindrome too long for its card says so in words", async () => {
    const long = `${"ab".repeat(80)}c${"ba".repeat(80)}`;
    seed([meta("one", "Noon"), meta("two", long)], { one: "Noon", two: long });
    await renderLibrary();

    // the center block already says it when the whole text is on the card
    const words = screen.getAllByText("Palindrome");
    expect(words.map((word) => word.className)).toEqual(["sr-only", ""]);
  });

  test("a document with a title and no letters has nothing to read", async () => {
    seed([meta("one", "", { title: "Only a title" })], { one: "" });
    await renderLibrary();

    expect(screen.getByRole("link", { name: "Only a title" })).not.toBeNull();
    expect(screen.getByText("No letters yet")).not.toBeNull();
    openActions("Only a title");
    expect(screen.queryByRole("button", { name: /^Read “/ })).toBeNull();
    expect(screen.getByRole("button", { name: /^Delete “/ })).not.toBeNull();
  });

  test("filters by favorites and palindromes, and searches the current view", async () => {
    seed([meta("one", "Level"), meta("two", "spoon", { starred: true }), meta("three", "guitar")], {
      one: "Level",
      two: "spoon",
      three: "guitar",
    });
    await renderLibrary();

    fireEvent.click(screen.getByRole("button", { name: "Favorites" }));
    expect(cardLink("spoon")).not.toBeNull();
    expect(cardLink("Level")).toBeNull();

    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "spoo" } });
    expect(screen.getByText("1 match")).not.toBeNull();

    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Palindromes" }));
    expect(cardLink("Level")).not.toBeNull();
    expect(cardLink("spoon")).toBeNull();
  });

  test("search reads beyond the 120-character preview", async () => {
    const text = `${"x".repeat(150)} hidden phrase`;
    seed([meta("one", text, { starred: true })], { one: text });
    await renderLibrary();

    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "hidden" } });

    expect(await screen.findByRole("link", { name: previewOf(text) })).not.toBeNull();
  });

  test("the star marks a favorite and leaves the row where it is", async () => {
    seed([meta("one", "Level")], { one: "Level" });
    await renderLibrary();

    fireEvent.click(screen.getByRole("button", { name: "Favorites" }));
    expect(screen.getByText(/No favorites yet/)).not.toBeNull();
    // an empty tab has nothing to count; the search stays, so the tabs under
    // it do not move
    expect(screen.queryByRole("searchbox")).not.toBeNull();
    expect(screen.queryByText("0 documents")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "All" }));
    fireEvent.click(screen.getByRole("button", { name: "Add “Level” to favorites" }));

    expect(
      await screen.findByRole("button", { name: "Remove “Level” from favorites" }),
    ).not.toBeNull();
    expect(cardLink("Level")).not.toBeNull();
    const index = JSON.parse(localStorage.getItem(DOCS_INDEX_KEY) ?? "{}") as {
      documents: DocumentMeta[];
    };
    expect(index.documents[0]?.starred).toBe(true);
    // only a mark: no version is written for it
    expect(localStorage.getItem(versionsKey("one"))).toBeNull();
  });

  test("removing a favorite from the Favorites view keeps the focus on the page", async () => {
    seed([meta("one", "Level", { starred: true })], { one: "Level" });
    await renderLibrary();

    const favorites = screen.getByRole("button", { name: "Favorites" });
    fireEvent.click(favorites);
    fireEvent.click(screen.getByRole("button", { name: "Remove “Level” from favorites" }));

    expect(await screen.findByText(/No favorites yet/)).not.toBeNull();
    expect(document.activeElement).toBe(favorites);
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    expect(cardLink("Level")).not.toBeNull();
  });

  test("deleting twice keeps both documents undoable", async () => {
    seed([meta("one", "Level", { starred: true }), meta("two", "Noon", { starred: true })], {
      one: "Level",
      two: "Noon",
    });
    await renderLibrary();

    deleteDocument("Level");
    expect(await screen.findByText("Deleted.")).not.toBeNull();
    deleteDocument("Noon");
    expect(await screen.findByText("2 deleted.")).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(await screen.findByText("Deleted.")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(await screen.findByText("2 documents")).not.toBeNull();
  });

  test("deleting a document open in another tab asks first and keeps it on cancel", async () => {
    seed([meta("one", "Level", { starred: true })], { one: "Level" });
    await renderLibrary(fakePresence(["one"]));

    const actions = screen.getByRole("button", { name: "Actions for “Level”" });
    deleteDocument("Level");

    expect(await screen.findByText(/This document is open in another tab/)).not.toBeNull();
    expect(screen.getByRole("button", { name: "Delete anyway" })).toBe(document.activeElement);
    expect(localStorage.getItem(docKey("one"))).not.toBeNull();
    expect(screen.queryByText("Recently deleted")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByText(/This document is open in another tab/)).toBeNull();
    expect(actions).toBe(document.activeElement);
    expect(localStorage.getItem(docKey("one"))).not.toBeNull();

    deleteDocument("Level");
    await screen.findByText(/This document is open in another tab/);
    fireEvent.click(screen.getByRole("button", { name: "Delete anyway" }));
    expect(await screen.findByText("Recently deleted")).not.toBeNull();
    expect(screen.queryByText(/This document is open in another tab/)).toBeNull();
  });

  test("a document no other tab holds is deleted without asking", async () => {
    seed([meta("one", "Level", { starred: true })], { one: "Level" });
    await renderLibrary(fakePresence());

    deleteDocument("Level");

    expect(await screen.findByText("Recently deleted")).not.toBeNull();
    expect(screen.queryByText(/This document is open in another tab/)).toBeNull();
  });

  test("a deleted document waits in Recently deleted and can be restored", async () => {
    seed([meta("one", "Level", { starred: true })], { one: "Level" });
    await renderLibrary();

    deleteDocument("Level");

    expect(await screen.findByText("Recently deleted")).not.toBeNull();
    // the content is still there; only the index entry is gone
    expect(localStorage.getItem(docKey("one"))).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /^Restore “/ }));

    await waitFor(() => expect(cardLink("Level")).not.toBeNull());
    expect(screen.queryByText("Recently deleted")).toBeNull();
  });

  test("restoring from the trash shows the document whatever the filter was", async () => {
    seed([meta("one", "Level", { starred: true }), meta("two", "Noon")], {
      one: "Level",
      two: "Noon",
    });
    await renderLibrary();

    deleteDocument("Noon");
    expect(await screen.findByText("Recently deleted")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Favorites" }));
    fireEvent.click(screen.getByRole("button", { name: /^Restore “/ }));

    await waitFor(() => expect(cardLink("Noon")).not.toBeNull());
    expect(screen.getByRole("button", { name: "All" }).getAttribute("aria-pressed")).toBe("true");
  });

  test("Read opens the reader with the document's text and its source id", async () => {
    seed([meta("one", "A man, a plan, a canal: Panama", { starred: true })], {
      one: "A man, a plan, a canal: Panama",
    });
    await renderLibrary();

    openActions("A man, a plan, a canal: Panama");
    fireEvent.click(screen.getByRole("button", { name: /^Read “/ }));

    const reader = (await screen.findByTestId("reader-hash")).textContent ?? "";
    expect(reader).toContain("doc=one");
    expect(reader).not.toContain("t=");
  });

  test("New creates a pending document and opens it", async () => {
    await renderLibrary();

    fireEvent.click(screen.getByRole("button", { name: "New palindrome" }));

    expect((await screen.findByTestId("doc-path")).textContent).toMatch(/^\/d\//);
    const path = screen.getByTestId("doc-path").textContent ?? "";
    const id = path.replace("/d/", "");
    expect(localStorage.getItem(docKey(id))).not.toBeNull();
    const index = JSON.parse(localStorage.getItem(DOCS_INDEX_KEY) ?? "{}") as {
      documents: DocumentMeta[];
    };
    expect(index.documents ?? []).toEqual([]);
  });

  test("backing up downloads the file and records the timestamp", async () => {
    seed([meta("one", "Level")], { one: "Level" });
    await renderLibrary();

    fireEvent.click(screen.getByRole("button", { name: "Back up" }));

    await waitFor(() =>
      expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), expect.stringMatching(/\.json$/)),
    );
    await waitFor(() => {
      const index = JSON.parse(localStorage.getItem(DOCS_INDEX_KEY) ?? "{}") as {
        lastBackupAt: string | null;
      };
      expect(index.lastBackupAt).not.toBeNull();
    });
  });

  test("an old backup shows a suggestion to download a fresh one", async () => {
    const old = new Date(Date.now() - 31 * 86_400_000).toISOString();
    seed([meta("one", "Level", { starred: true })], { one: "Level" }, old);
    await renderLibrary();

    expect(
      screen.getByText(
        "It has been a while since your last backup — downloading a fresh one is a good idea.",
      ),
    ).not.toBeNull();
  });

  test("many documents changed since a recent backup shows the nudge", async () => {
    const lastBackupAt = new Date(Date.now() - 60_000).toISOString();
    const updatedAt = new Date().toISOString();
    const documents = Array.from({ length: 10 }, (_, index) =>
      meta(`doc-${index}`, "Level", { starred: true, updatedAt }),
    );
    seed(
      documents,
      Object.fromEntries(documents.map((document) => [document.id, "Level"])),
      lastBackupAt,
    );
    await renderLibrary();

    expect(
      screen.getByText(
        "Many documents changed since your last backup — consider downloading a fresh one.",
      ),
    ).not.toBeNull();
  });

  test("a fresh backup with few changes shows no nudge", async () => {
    const lastBackupAt = new Date(Date.now() - 60_000).toISOString();
    seed([meta("one", "Level", { starred: true })], { one: "Level" }, lastBackupAt);
    await renderLibrary();

    expect(screen.queryByText(/downloading a fresh one|consider downloading/)).toBeNull();
  });

  test("a backup imports its documents and reports the merge", async () => {
    const backup = serializeBackup(
      buildBackup({
        documents: [
          {
            id: "imported",
            title: "Imported",
            createdAt: AT,
            updatedAt: AT,
            starred: true,
            text: "Level",
            versions: [],
          },
        ],
        at: AT,
      }),
    );
    await renderLibrary();

    fireEvent.click(screen.getByRole("button", { name: "Import" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Or paste the backup here"), {
      target: { value: backup },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Import" }));

    expect(await screen.findByText(/Imported 1 new and updated 0/)).not.toBeNull();
    expect(screen.getByText("Imported")).not.toBeNull();
  });

  test("an import the browser cannot store does not blame the file", async () => {
    const backup = serializeBackup(buildBackup({ documents: [], at: AT }));
    await renderLibrary();

    fireEvent.click(screen.getByRole("button", { name: "Import" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Or paste the backup here"), {
      target: { value: backup },
    });
    // the index breaks after the page loaded, so the write is refused
    localStorage.setItem(DOCS_INDEX_KEY, "{broken");
    fireEvent.click(within(dialog).getByRole("button", { name: "Import" }));

    expect(
      await within(dialog).findByText("The import couldn’t be saved in this browser."),
    ).not.toBeNull();
  });

  test("a corrupt index offers raw export and a reset that clears the orphan keys", async () => {
    localStorage.setItem(DOCS_INDEX_KEY, "{broken");
    localStorage.setItem(
      docKey("orphan"),
      JSON.stringify({
        version: 2,
        revision: "rev-orphan",
        text: "Level",
        doc: textToDoc("Level"),
      }),
    );
    await renderLibrary();

    expect(screen.getByText(/Couldn’t open your library/)).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Download data copy" }));
    expect(downloadBlob).toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Reset the library" }));
    expect(
      screen.getByRole("button", { name: "Delete every document? This can’t be undone." }),
    ).toBe(document.activeElement);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("button", { name: "Reset the library" })).toBe(document.activeElement);

    fireEvent.click(screen.getByRole("button", { name: "Reset the library" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Delete every document? This can’t be undone." }),
    );

    expect(await screen.findByText(/No documents yet/)).not.toBeNull();
    expect(screen.getByRole("heading", { name: "Library" })).toBe(document.activeElement);
    await waitFor(() => expect(localStorage.getItem(docKey("orphan"))).toBeNull());
  });

  test("a backup leaves out unreadable documents and says so", async () => {
    seed([meta("one", "Level", { starred: true }), meta("missing", "Noon", { starred: true })], {
      one: "Level",
    });
    await renderLibrary();

    fireEvent.click(screen.getByRole("button", { name: "Back up" }));

    expect(await screen.findByText(/1 document couldn’t be read/)).not.toBeNull();
    const index = JSON.parse(localStorage.getItem(DOCS_INDEX_KEY) ?? "{}") as {
      lastBackupAt: string | null;
    };
    // a partial backup is not a completed backup
    expect(index.lastBackupAt).toBeNull();
  });

  test("a backup counts a corrupt timeline as unreadable and does not mark backed up", async () => {
    seed([meta("one", "Level", { starred: true })], { one: "Level" });
    localStorage.setItem(versionsKey("one"), "{broken");
    await renderLibrary();

    fireEvent.click(screen.getByRole("button", { name: "Back up" }));

    expect(await screen.findByText(/1 document couldn’t be read/)).not.toBeNull();
    const index = JSON.parse(localStorage.getItem(DOCS_INDEX_KEY) ?? "{}") as {
      lastBackupAt: string | null;
    };
    expect(index.lastBackupAt).toBeNull();
  });

  test("Copy backup is disabled when the library is too large for the clipboard", async () => {
    seed([meta("one", "Level", { starred: true, versionBytes: 6_000_000 })], { one: "Level" });
    await renderLibrary();

    const copy = screen.getByRole("button", { name: "Copy backup" });
    expect((copy as HTMLButtonElement).disabled).toBe(true);
    expect(copy.getAttribute("title")).toBe("Too large to copy; download the backup instead.");
  });

  test("a document's versions are readable from its stored timeline", async () => {
    seed([meta("one", "Level", { versionCount: 1, starred: true })], { one: "Level" });
    localStorage.setItem(
      versionsKey("one"),
      JSON.stringify({ version: 1, entries: [{ id: "v", text: "Level", at: AT, kind: "auto" }] }),
    );
    await renderLibrary();

    expect(screen.getByText("1 version")).not.toBeNull();
  });
});
