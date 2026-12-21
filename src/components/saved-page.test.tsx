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
    expect(screen.getByRole("button", { name: "New document" })).not.toBeNull();
    expect(screen.getByRole("button", { name: "Import" })).not.toBeNull();
  });

  test("explains how autosaved drafts differ from saved documents", async () => {
    seed([meta("one", "Level", { starred: true })], { one: "Level" });
    await renderLibrary();

    expect(
      screen.getByText(/Drafts save themselves and may be cleaned up; Saved documents stay/),
    ).not.toBeNull();
  });

  test("keeps Import beside New document and puts the backup card after the documents", async () => {
    seed([meta("one", "Level", { starred: true })], { one: "Level" });
    await renderLibrary();

    const document = screen.getByRole("link", { name: "Level" });
    const backUp = screen.getByRole("button", { name: "Back up" });
    expect(
      document.compareDocumentPosition(backUp) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    // in a non-empty library Import lives beside New document and opens the
    // same dialog as the empty-library button
    const imports = screen.getAllByRole("button", { name: "Import" });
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

    const row = screen.getByRole("link", { name: "Open “Level” in a new window" });
    expect(row.getAttribute("href")).toBe("/d/one");
    expect(row.getAttribute("target")).toBe("_blank");
  });

  test("lists the saved collection by default, with drafts one tab away", async () => {
    seed(
      [
        meta("one", "Level", {
          title: "My level",
          starred: true,
          updatedAt: LATER,
          versionCount: 2,
        }),
        meta("two", "spoon", { updatedAt: AT }),
      ],
      { one: "Level", two: "spoon" },
    );
    await renderLibrary();

    // Saved is the default view
    expect(screen.getByText("1 document")).not.toBeNull();
    expect(screen.getByText("My level")).not.toBeNull();
    expect(screen.queryByText("spoon")).toBeNull();
    expect(screen.getByText("palindrome")).not.toBeNull();
    // "draft" is a collection, not a text-status badge
    expect(screen.queryByText("draft")).toBeNull();
    expect(screen.getByText("2 versions")).not.toBeNull();
    expect(screen.getByRole("link", { name: "My level" }).getAttribute("href")).toBe("/d/one");

    fireEvent.click(screen.getByRole("button", { name: "Drafts" }));
    expect(screen.getByText("1 document")).not.toBeNull();
    expect(screen.getByText("spoon")).not.toBeNull();
    expect(screen.queryByText("Level")).toBeNull();
  });

  test("filters by saved and palindromes, and searches the current view", async () => {
    seed([meta("one", "Level", { starred: true }), meta("two", "spoon")], {
      one: "Level",
      two: "spoon",
    });
    await renderLibrary();

    // Saved is the default, so the draft is only under Drafts
    expect(screen.getByText("Level")).not.toBeNull();
    expect(screen.queryByText("spoon")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Drafts" }));
    expect(screen.getByText("spoon")).not.toBeNull();
    expect(screen.queryByText("Level")).toBeNull();

    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "spoo" } });
    expect(screen.getByText("spoon")).not.toBeNull();
    expect(screen.getByText("1 match")).not.toBeNull();

    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Palindromes" }));
    expect(screen.getByText("Level")).not.toBeNull();
    expect(screen.queryByText("spoon")).toBeNull();
  });

  test("search reads beyond the 120-character preview", async () => {
    const text = `${"x".repeat(150)} hidden phrase`;
    seed([meta("one", text, { starred: true })], { one: text });
    await renderLibrary();

    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "hidden" } });

    expect(await screen.findByRole("link", { name: previewOf(text) })).not.toBeNull();
  });

  test("a library with only drafts opens on Drafts", async () => {
    seed([meta("one", "Level")], { one: "Level" });
    await renderLibrary();

    expect(screen.getByRole("button", { name: "Drafts" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(screen.getByRole("link", { name: "Level" })).not.toBeNull();
  });

  test("the empty Saved view points at the drafts, where Save writes through", async () => {
    seed([meta("one", "Level")], { one: "Level" });
    await renderLibrary();

    fireEvent.click(screen.getByRole("button", { name: "Saved" }));
    expect(screen.getByText(/Nothing saved yet/)).not.toBeNull();
    // an empty tab has nothing to search or count
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.queryByText("0 documents")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "View drafts" }));

    fireEvent.click(screen.getByRole("button", { name: /^Save “Level”$/ }));

    await waitFor(() => {
      const index = JSON.parse(localStorage.getItem(DOCS_INDEX_KEY) ?? "{}") as {
        documents: DocumentMeta[];
      };
      expect(index.documents[0]?.starred).toBe(true);
    });
    // the row moved out of Drafts into Saved
    await waitFor(() => expect(screen.queryByText("Level")).toBeNull());
    // and the page says so, with focus on the way there
    expect(screen.getByText("Moved to Saved.")).not.toBeNull();
    const viewSaved = screen.getByRole("button", { name: "View saved" });
    expect(document.activeElement).toBe(viewSaved);
    fireEvent.click(viewSaved);
    expect(screen.queryByText("Moved to Saved.")).toBeNull();
    expect(
      await screen.findByRole("button", { name: /^Remove “Level” from saved$/ }),
    ).not.toBeNull();
  });

  test("unstarring moves a document to drafts and can be undone", async () => {
    seed([meta("one", "Level", { starred: true })], { one: "Level" });
    await renderLibrary();

    fireEvent.click(screen.getByRole("button", { name: /^Remove “Level” from saved$/ }));
    expect(await screen.findByText("Moved to drafts.")).not.toBeNull();
    await waitFor(() => expect(screen.queryByText("Level")).toBeNull());

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(await screen.findByText("Level")).not.toBeNull();
    await waitFor(() => {
      const index = JSON.parse(localStorage.getItem(DOCS_INDEX_KEY) ?? "{}") as {
        documents: DocumentMeta[];
      };
      expect(index.documents[0]?.starred).toBe(true);
    });
  });

  test("deleting twice keeps both documents undoable", async () => {
    seed([meta("one", "Level", { starred: true }), meta("two", "Noon", { starred: true })], {
      one: "Level",
      two: "Noon",
    });
    await renderLibrary();

    fireEvent.click(screen.getAllByRole("button", { name: /^Delete “/ })[0]!);
    expect(await screen.findByText("Deleted.")).not.toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: /^Delete “/ })[0]!);
    expect(await screen.findByText("2 deleted.")).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(await screen.findByText("Deleted.")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(await screen.findByText("2 documents")).not.toBeNull();
  });

  test("deleting a document open in another tab asks first and keeps it on cancel", async () => {
    seed([meta("one", "Level", { starred: true })], { one: "Level" });
    await renderLibrary(fakePresence(["one"]));

    const deleteButton = screen.getByRole("button", { name: /^Delete “Level”$/ });
    fireEvent.click(deleteButton);

    expect(await screen.findByText(/This document is open in another tab/)).not.toBeNull();
    expect(screen.getByRole("button", { name: "Delete anyway" })).toBe(document.activeElement);
    expect(localStorage.getItem(docKey("one"))).not.toBeNull();
    expect(screen.queryByText("Recently deleted")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByText(/This document is open in another tab/)).toBeNull();
    expect(deleteButton).toBe(document.activeElement);
    expect(localStorage.getItem(docKey("one"))).not.toBeNull();

    fireEvent.click(deleteButton);
    await screen.findByText(/This document is open in another tab/);
    fireEvent.click(screen.getByRole("button", { name: "Delete anyway" }));
    expect(await screen.findByText("Recently deleted")).not.toBeNull();
    expect(screen.queryByText(/This document is open in another tab/)).toBeNull();
  });

  test("a document no other tab holds is deleted without asking", async () => {
    seed([meta("one", "Level", { starred: true })], { one: "Level" });
    await renderLibrary(fakePresence());

    fireEvent.click(screen.getByRole("button", { name: /^Delete “Level”$/ }));

    expect(await screen.findByText("Recently deleted")).not.toBeNull();
    expect(screen.queryByText(/This document is open in another tab/)).toBeNull();
  });

  test("a deleted document waits in Recently deleted and can be restored", async () => {
    seed([meta("one", "Level", { starred: true })], { one: "Level" });
    await renderLibrary();

    fireEvent.click(screen.getByRole("button", { name: /^Delete “/ }));

    expect(await screen.findByText("Recently deleted")).not.toBeNull();
    // the content is still there; only the index entry is gone
    expect(localStorage.getItem(docKey("one"))).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /^Restore “/ }));

    expect(await screen.findByRole("link", { name: "Level" })).not.toBeNull();
    expect(screen.queryByText("Recently deleted")).toBeNull();
  });

  test("restoring a draft from the trash brings the Drafts view back", async () => {
    seed([meta("one", "Level", { starred: true }), meta("two", "Noon")], {
      one: "Level",
      two: "Noon",
    });
    await renderLibrary();

    fireEvent.click(screen.getByRole("button", { name: "Drafts" }));
    fireEvent.click(await screen.findByRole("button", { name: /^Delete “/ }));
    expect(await screen.findByText("Recently deleted")).not.toBeNull();

    // restores from the Saved view, where the draft would otherwise vanish
    fireEvent.click(screen.getByRole("button", { name: "Saved" }));
    fireEvent.click(screen.getByRole("button", { name: /^Restore “/ }));

    expect(await screen.findByText("Restored to drafts.")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Drafts" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(await screen.findByRole("link", { name: "Noon" })).not.toBeNull();
  });

  test("Read opens the reader with the document's text and its source id", async () => {
    seed([meta("one", "A man, a plan, a canal: Panama", { starred: true })], {
      one: "A man, a plan, a canal: Panama",
    });
    await renderLibrary();

    fireEvent.click(screen.getByRole("button", { name: /^Read “/ }));

    const reader = (await screen.findByTestId("reader-hash")).textContent ?? "";
    expect(reader).toContain("doc=one");
    expect(reader).not.toContain("t=");
  });

  test("New creates a pending document and opens it", async () => {
    await renderLibrary();

    fireEvent.click(screen.getByRole("button", { name: "New document" }));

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
