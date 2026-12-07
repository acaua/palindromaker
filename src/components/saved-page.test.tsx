import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { Outlet, createRootRoute, createRoute, useRouterState } from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";

vi.mock("@/lib/download", () => ({ downloadBlob: vi.fn() }));

import SavedPage from "@/components/saved-page";
import { DOCS_INDEX_KEY, docKey, previewOf } from "@/lib/documents";
import type { DocumentMeta } from "@/lib/documents";
import { buildBackup, serializeBackup } from "@/lib/backup";
import { downloadBlob } from "@/lib/download";
import { letterCountOf, readsBothWays } from "@/lib/letters";
import { textToDoc } from "@/lib/share-link";
import { versionsKey } from "@/lib/versions";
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

const seed = (documents: DocumentMeta[], texts: Record<string, string>) => {
  localStorage.setItem(
    DOCS_INDEX_KEY,
    JSON.stringify({ version: 1, documents, lastBackupAt: null }),
  );
  for (const [id, text] of Object.entries(texts)) {
    localStorage.setItem(docKey(id), JSON.stringify({ version: 1, text, doc: textToDoc(text) }));
  }
};

const ReaderProbe = () => {
  const hash = useRouterState({ select: ({ location }) => location.hash });
  return <p data-testid="reader-hash">{hash}</p>;
};

const DocProbe = () => {
  const hash = useRouterState({ select: ({ location }) => location.pathname });
  return <p data-testid="doc-path">{hash}</p>;
};

async function renderLibrary() {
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
  });
  await screen.findByRole("heading", { name: "My palindromes" });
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
    expect(screen.getByText("Not backed up yet.")).not.toBeNull();
  });

  test("lists documents with titles, badges, counts and links", async () => {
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

    expect(screen.getByText("2 documents")).not.toBeNull();
    expect(screen.getByText("My level")).not.toBeNull();
    expect(screen.getByText("spoon")).not.toBeNull();
    expect(screen.getByText("palindrome")).not.toBeNull();
    expect(screen.getByText("draft")).not.toBeNull();
    expect(screen.getByText("2 versions")).not.toBeNull();
    expect(screen.getByRole("link", { name: "My level" }).getAttribute("href")).toBe("/d/one");
  });

  test("filters by saved and palindromes, and searches previews", async () => {
    seed([meta("one", "Level", { starred: true }), meta("two", "spoon")], {
      one: "Level",
      two: "spoon",
    });
    await renderLibrary();

    fireEvent.click(screen.getByRole("button", { name: "Saved" }));
    expect(screen.getByText("Level")).not.toBeNull();
    expect(screen.queryByText("spoon")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Palindromes" }));
    expect(screen.getByText("Level")).not.toBeNull();
    expect(screen.queryByText("spoon")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "All" }));
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "spoo" } });
    expect(screen.getByText("spoon")).not.toBeNull();
    expect(screen.queryByText("Level")).toBeNull();
    expect(screen.getByText("1 match")).not.toBeNull();
  });

  test("starring writes through to the index", async () => {
    seed([meta("one", "Level")], { one: "Level" });
    await renderLibrary();

    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    const index = JSON.parse(localStorage.getItem(DOCS_INDEX_KEY) ?? "{}") as {
      documents: DocumentMeta[];
    };
    expect(index.documents[0]?.starred).toBe(true);
    expect(screen.getByRole("button", { name: "Remove from saved" })).not.toBeNull();
  });

  test("deleting can be undone", async () => {
    seed([meta("one", "Level")], { one: "Level" });
    await renderLibrary();

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));

    expect(screen.queryByText("Level")).toBeNull();
    expect(screen.getByText("Deleted.")).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByText("Level")).not.toBeNull();
  });

  test("Read opens the reader with the document's text", async () => {
    seed([meta("one", "A man, a plan, a canal: Panama")], {
      one: "A man, a plan, a canal: Panama",
    });
    await renderLibrary();

    fireEvent.click(screen.getByRole("button", { name: "Read" }));

    expect((await screen.findByTestId("reader-hash")).textContent).toContain(
      "t=A man%2C a plan%2C a canal%3A Panama",
    );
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

    expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), expect.stringMatching(/\.json$/));
    const index = JSON.parse(localStorage.getItem(DOCS_INDEX_KEY) ?? "{}") as {
      lastBackupAt: string | null;
    };
    expect(index.lastBackupAt).not.toBeNull();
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

  test("a corrupt index offers raw export and a reset", async () => {
    localStorage.setItem(DOCS_INDEX_KEY, "{broken");
    await renderLibrary();

    expect(screen.getByText(/couldn’t be read/)).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Export raw data" }));
    expect(downloadBlob).toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Reset the index" }));
    fireEvent.click(screen.getByRole("button", { name: "Reset everything?" }));

    expect(screen.getByText(/No documents yet/)).not.toBeNull();
  });

  test("a document's versions are readable from its stored timeline", async () => {
    seed([meta("one", "Level", { versionCount: 1 })], { one: "Level" });
    localStorage.setItem(
      versionsKey("one"),
      JSON.stringify({ version: 1, entries: [{ id: "v", text: "Level", at: AT, kind: "auto" }] }),
    );
    await renderLibrary();

    expect(screen.getByText("1 version")).not.toBeNull();
  });
});
