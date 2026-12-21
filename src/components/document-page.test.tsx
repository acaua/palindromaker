import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";

vi.mock("@/lib/download", () => ({ downloadBlob: vi.fn() }));

import { AppEnvironmentProvider } from "@/components/app-environment-context";
import DocumentPage from "@/components/document-page";
import { localBackend } from "@/lib/content-backend";
import { docKey } from "@/lib/documents";
import { downloadBlob } from "@/lib/download";
import { openAppEnvironment } from "@/lib/app-environment";
import { messages, setUiLanguage } from "@/lib/i18n";
import { liveDocumentId, setLiveDocumentId } from "@/lib/live-document";
import { SAMPLE_CONTENT } from "@/lib/sample";
import { MemoryStorage } from "@/test/storages";
import { createTestQueryClient, TestQueryClientProvider } from "@/test/query-client";

const renderDocument = (environment: ReturnType<typeof openAppEnvironment>, id: string) => {
  const rootRoute = createRootRoute({ component: () => <Outlet /> });
  const documentRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/d/$id",
    component: DocumentPage,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([documentRoute]),
    history: createMemoryHistory({ initialEntries: [`/d/${id}`] }),
  });
  render(
    <AppEnvironmentProvider environment={environment}>
      <TestQueryClientProvider client={createTestQueryClient()}>
        <RouterProvider router={router} />
      </TestQueryClientProvider>
    </AppEnvironmentProvider>,
  );
};

afterEach(() => {
  cleanup();
  setUiLanguage("en");
  setLiveDocumentId(null);
});

describe("DocumentPage", () => {
  test("a blocked-storage sample follows the current UI language and marks the document live", async () => {
    // the app opened in Portuguese, then the reader switched the UI to English
    const environment = openAppEnvironment({ storage: null, detectedLanguages: ["pt"] });
    expect(environment.uiLanguage).toBe("pt");
    setUiLanguage("en");

    renderDocument(environment, "blocked");

    const editor = await screen.findByRole("textbox", { name: "Palindrome editor" });
    expect(editor.textContent).toBe(SAMPLE_CONTENT);
    await waitFor(() => expect(liveDocumentId()).toBe("blocked"));
  });

  test("a pending document is live even before it is indexed", async () => {
    const environment = openAppEnvironment({
      storage: new MemoryStorage(),
      detectedLanguages: ["en"],
    });
    const id = await environment.documents.create({ text: "", index: false });
    expect(id).not.toBeNull();
    environment.prefs.write({ lastDocId: id!, pendingDocId: id! });

    renderDocument(environment, id!);

    expect(await screen.findByRole("textbox", { name: "Palindrome editor" })).not.toBeNull();
    await waitFor(() => expect(liveDocumentId()).toBe(id));
  });

  test("the tagline is only shown until the document has a title", async () => {
    const environment = openAppEnvironment({
      storage: new MemoryStorage(),
      detectedLanguages: ["en"],
    });
    const untitled = await environment.documents.create({ text: "", index: true });
    renderDocument(environment, untitled!);

    expect(await screen.findByText(messages.en["app.tagline"])).not.toBeNull();
    cleanup();

    const titled = await environment.documents.create({ text: "Level", index: true });
    environment.documents.rename(titled!, "My title", "Level");
    renderDocument(environment, titled!);

    await screen.findByRole("textbox", { name: "Palindrome editor" });
    expect(screen.queryByText(messages.en["app.tagline"])).toBeNull();
  });

  test("a title saves while typing without waiting for blur", async () => {
    const environment = openAppEnvironment({
      storage: new MemoryStorage(),
      detectedLanguages: ["en"],
    });
    const id = await environment.documents.create({ text: "", index: false });

    renderDocument(environment, id!);
    const input = (await screen.findByRole("textbox", {
      name: "Document title",
    })) as HTMLInputElement;

    fireEvent.change(input, { target: { value: "A kept title" } });
    expect(input.value).toBe("A kept title");
    // no blur event: the debounce alone persists the title and, because a
    // title counts as document content, indexes the pending draft
    await waitFor(() => expect(environment.documents.meta(id!)?.title).toBe("A kept title"));
    expect(input.value).toBe("A kept title");
  });

  test("opening an indexed document clears a stale pending pointer", async () => {
    const environment = openAppEnvironment({
      storage: new MemoryStorage(),
      detectedLanguages: ["en"],
    });
    const id = await environment.documents.create({ text: "Level", index: true });
    environment.windowSession.write({ pendingDocId: id!, currentDocId: id! });
    environment.prefs.write({ pendingDocId: id!, lastDocId: id! });

    renderDocument(environment, id!);
    await screen.findByRole("textbox", { name: "Palindrome editor" });

    await waitFor(() => expect(environment.windowSession.read().pendingDocId).toBeUndefined());
    expect(environment.prefs.read().pendingDocId).toBeUndefined();
  });

  test("pagehide flushes a title that is still inside the debounce", async () => {
    const environment = openAppEnvironment({
      storage: new MemoryStorage(),
      detectedLanguages: ["en"],
    });
    const id = await environment.documents.create({ text: "Level", index: true });

    renderDocument(environment, id!);
    const input = (await screen.findByRole("textbox", {
      name: "Document title",
    })) as HTMLInputElement;

    fireEvent.change(input, { target: { value: "Closing now" } });
    expect(environment.documents.meta(id!)?.title).toBeNull();
    window.dispatchEvent(new Event("pagehide"));
    expect(environment.documents.meta(id!)?.title).toBe("Closing now");
  });

  test("a failed title write keeps what the user typed", async () => {
    const environment = openAppEnvironment({
      storage: new MemoryStorage(),
      detectedLanguages: ["en"],
    });
    const id = await environment.documents.create({ text: "Level", index: true });
    const rename = vi.fn(() => null);
    const failing = { ...environment, documents: { ...environment.documents, rename } };

    renderDocument(failing, id!);
    const input = (await screen.findByRole("textbox", {
      name: "Document title",
    })) as HTMLInputElement;

    fireEvent.change(input, { target: { value: "Still typing" } });
    fireEvent.blur(input);
    expect(rename).toHaveBeenCalledWith(id, "Still typing", "Level");
    expect(input.value).toBe("Still typing");
  });

  test("a missing document does not mark itself live", async () => {
    const environment = openAppEnvironment({
      storage: new MemoryStorage(),
      detectedLanguages: ["en"],
    });

    renderDocument(environment, "missing");

    expect(await screen.findByRole("heading", { name: "Document not found" })).not.toBeNull();
    expect(liveDocumentId()).toBeNull();
    expect(screen.queryByRole("button", { name: "Download JSON" })).toBeNull();
  });

  test("a schema-invalid record stays downloadable as raw JSON", async () => {
    const storage = new MemoryStorage();
    const environment = openAppEnvironment({
      storage,
      detectedLanguages: ["en"],
    });
    const raw = JSON.stringify({
      version: 2,
      revision: "rev-bad",
      text: "Level",
      doc: { type: "doc", content: [{ type: "bogus" }] },
    });
    storage.setItem(docKey("bad"), raw);

    renderDocument(environment, "bad");

    expect(await screen.findByRole("heading", { name: "Document not found" })).not.toBeNull();
    expect(screen.getByText(/stored in this browser, but the editor can’t open/)).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Download JSON" }));
    expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), "palindromaker-bad-raw.json");
    expect(liveDocumentId()).toBeNull();
    // the raw record is only read, never rewritten
    expect(storage.getItem(docKey("bad"))).toBe(raw);
  });

  test("a record is still downloadable when the first read throws", async () => {
    const storage = new MemoryStorage();
    const base = localBackend(storage);
    const raw = JSON.stringify({
      version: 2,
      revision: "rev-bad",
      text: "Level",
      doc: { type: "doc", content: [{ type: "bogus" }] },
    });
    let reads = 0;
    const flaky = {
      ...base,
      readDoc: async () => {
        reads += 1;
        if (reads === 1) throw new Error("transient read failure");
        return raw;
      },
    };
    const environment = openAppEnvironment({
      storage,
      detectedLanguages: ["en"],
      backend: flaky,
    });

    renderDocument(environment, "bad");

    expect(await screen.findByRole("heading", { name: "Document not found" })).not.toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: "Download JSON" }));
    expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), "palindromaker-bad-raw.json");
  });

  test("an unreadable record is still downloadable", async () => {
    const storage = new MemoryStorage();
    const environment = openAppEnvironment({
      storage,
      detectedLanguages: ["en"],
    });
    storage.setItem(docKey("broken"), "{not json");

    renderDocument(environment, "broken");

    expect(await screen.findByRole("heading", { name: "Document not found" })).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Download JSON" }));
    expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), "palindromaker-broken-raw.json");
  });
});
