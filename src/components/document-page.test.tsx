import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
import { validateDocumentSearch } from "@/lib/challenge-search";
import { readChallengeAttempt } from "@/lib/challenge-attempt";
import { localBackend } from "@/lib/content-backend";
import { docKey } from "@/lib/documents";
import { downloadBlob } from "@/lib/download";
import { openAppEnvironment } from "@/lib/app-environment";
import { messages, setUiLanguage } from "@/lib/i18n";
import { dayKey } from "@/lib/local-day";
import { liveDocumentId, setLiveDocumentId } from "@/lib/live-document";
import { SAMPLE_CONTENT } from "@/lib/sample";
import { textToDoc } from "@/lib/share-link";
import { fakePresence } from "@/test/presence";
import { MemoryStorage } from "@/test/storages";
import { createTestQueryClient, TestQueryClientProvider } from "@/test/query-client";

const renderDocument = (
  environment: ReturnType<typeof openAppEnvironment>,
  id: string,
  search = "",
  { strict = false }: { strict?: boolean } = {},
) => {
  const rootRoute = createRootRoute({ component: () => <Outlet /> });
  const documentRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/d/$id",
    component: DocumentPage,
    validateSearch: validateDocumentSearch,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([documentRoute]),
    history: createMemoryHistory({ initialEntries: [`/d/${id}${search}`] }),
  });
  const tree = (
    <AppEnvironmentProvider environment={environment}>
      <TestQueryClientProvider client={createTestQueryClient()}>
        <RouterProvider router={router} />
      </TestQueryClientProvider>
    </AppEnvironmentProvider>
  );
  render(strict ? <StrictMode>{tree}</StrictMode> : tree);
  return router;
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
  test("an open-elsewhere card replaces the editor when another tab owns the document", async () => {
    const presence = fakePresence();
    const environment = openAppEnvironment({
      storage: new MemoryStorage(),
      detectedLanguages: ["en"],
      presence,
    });
    const id = (await environment.documents.create({ text: "Level", index: true }))!;
    environment.documents.rename(id, "My level", "Level");
    presence.holdElsewhere(id);

    renderDocument(environment, id);

    expect(
      await screen.findByRole("heading", { name: "This palindrome is open in another tab" }),
    ).not.toBeNull();
    expect(screen.getByText("My level")).not.toBeNull();
    expect(screen.queryByRole("textbox", { name: "Palindrome editor" })).toBeNull();
    expect(screen.getByRole("button", { name: "Open a copy" })).not.toBeNull();
    expect(screen.getByRole("button", { name: "Edit here anyway" })).not.toBeNull();
    // this tab never claimed the document
    expect(presence.mine.has(id)).toBe(false);
  });

  test("Edit here anyway opens the editor without claiming the document", async () => {
    const presence = fakePresence();
    const environment = openAppEnvironment({
      storage: new MemoryStorage(),
      detectedLanguages: ["en"],
      presence,
    });
    const id = (await environment.documents.create({ text: "Level", index: true }))!;
    presence.holdElsewhere(id);

    renderDocument(environment, id);
    fireEvent.click(await screen.findByRole("button", { name: "Edit here anyway" }));

    expect(await screen.findByRole("textbox", { name: "Palindrome editor" })).not.toBeNull();
    expect(presence.mine.has(id)).toBe(false);
    expect(liveDocumentId()).toBe(id);
  });

  test("the card re-checks on focus and opens the document once it is free", async () => {
    const presence = fakePresence();
    const environment = openAppEnvironment({
      storage: new MemoryStorage(),
      detectedLanguages: ["en"],
      presence,
    });
    const id = (await environment.documents.create({ text: "Level", index: true }))!;
    presence.holdElsewhere(id);

    renderDocument(environment, id);
    await screen.findByRole("heading", { name: "This palindrome is open in another tab" });
    // let the card's focus listener attach before the focus event
    await act(async () => {});

    presence.releaseElsewhere(id);
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });

    const open = await screen.findByRole("button", { name: "Open in this tab" });
    expect(screen.queryByRole("button", { name: "Open a copy" })).toBeNull();
    fireEvent.click(open);

    expect(await screen.findByRole("textbox", { name: "Palindrome editor" })).not.toBeNull();
    expect(presence.mine.has(id)).toBe(true);
  });

  test("Open a copy makes an unstarred titled draft and moves the tab there", async () => {
    const presence = fakePresence();
    const environment = openAppEnvironment({
      storage: new MemoryStorage(),
      detectedLanguages: ["en"],
      presence,
    });
    const id = (await environment.documents.create({ text: "Level", index: true }))!;
    environment.documents.rename(id, "My level", "Level");
    presence.holdElsewhere(id);

    const router = renderDocument(environment, id);
    fireEvent.click(await screen.findByRole("button", { name: "Open a copy" }));

    const editor = await screen.findByRole("textbox", { name: "Palindrome editor" });
    expect(editor.textContent).toBe("Level");
    const copied = environment.documents.index().index.documents.filter((meta) => meta.id !== id);
    expect(copied).toHaveLength(1);
    const copy = copied[0]!;
    expect(copy).toMatchObject({ title: "My level (copy)", starred: false });
    expect(await environment.documents.readText(copy.id)).toBe("Level");
    expect(router.state.location.pathname).toBe(`/d/${copy.id}`);
    await waitFor(() => expect(presence.mine.has(copy.id)).toBe(true));
    // the original stays with the other tab
    expect(presence.heldElsewhere.has(id)).toBe(true);
  });

  test("a copy opened from the card keeps an attached challenge and repoints the attempt", async () => {
    const presence = fakePresence();
    const environment = openAppEnvironment({
      storage: new MemoryStorage(),
      detectedLanguages: ["en"],
      presence,
    });
    const id = (await environment.documents.create({ text: "Level", index: true }))!;
    presence.holdElsewhere(id);

    const router = renderDocument(environment, id, "?challenge=pt-contains-mar");
    fireEvent.click(await screen.findByRole("button", { name: "Open a copy" }));
    await screen.findByRole("textbox", { name: "Palindrome editor" });

    const copied = environment.documents.index().index.documents.find((meta) => meta.id !== id)!;
    expect(router.state.location.pathname).toBe(`/d/${copied.id}`);
    expect(router.state.location.searchStr).toContain("challenge=pt-contains-mar");
    expect(readChallengeAttempt(environment.storage!, dayKey(new Date()), "pt-contains-mar")).toBe(
      copied.id,
    );
  });

  test("pagehide releases the claim and a bfcache pageshow claims it again", async () => {
    const presence = fakePresence();
    const environment = openAppEnvironment({
      storage: new MemoryStorage(),
      detectedLanguages: ["en"],
      presence,
    });
    const id = (await environment.documents.create({ text: "Level", index: true }))!;

    renderDocument(environment, id);
    await screen.findByRole("textbox", { name: "Palindrome editor" });
    await waitFor(() => expect(presence.mine.has(id)).toBe(true));

    act(() => {
      window.dispatchEvent(new Event("pagehide"));
    });
    await waitFor(() => expect(presence.mine.has(id)).toBe(false));

    act(() => {
      const event = new Event("pageshow");
      Object.defineProperty(event, "persisted", { value: true });
      window.dispatchEvent(event);
    });
    await waitFor(() => expect(presence.mine.has(id)).toBe(true));
  });

  test("a save that loses the race moves the tab to a copy with the notice strip", async () => {
    const presence = fakePresence();
    const storage = new MemoryStorage();
    const environment = openAppEnvironment({ storage, detectedLanguages: ["en"], presence });
    const id = (await environment.documents.create({ text: "A b, b a", index: true }))!;
    environment.documents.rename(id, "My doc", "A b, b a");

    const router = renderDocument(environment, id);
    const textbox = await screen.findByRole("textbox", { name: "Palindrome editor" });

    // another tab saves a newer revision of the same record
    const other = JSON.stringify({
      version: 2,
      revision: "rev-other",
      text: "Other",
      doc: textToDoc("Other"),
    });
    storage.setItem(docKey(id), other);

    textbox.focus();
    fireEvent.paste(textbox, { clipboardData: { getData: () => "x" } });

    await waitFor(() => expect(router.state.location.pathname).not.toBe(`/d/${id}`), {
      timeout: 3000,
    });
    const newId = router.state.location.pathname.replace("/d/", "");
    expect(await screen.findByText(/changed in another tab/)).not.toBeNull();
    expect(storage.getItem(docKey(id))).toBe(other);
    expect(environment.documents.meta(newId)).toMatchObject({
      title: "My doc (copy)",
      starred: false,
    });
    expect(await environment.documents.readText(newId)).toContain("x");

    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByText(/changed in another tab/)).toBeNull();
  });
  test("StrictMode's double mount leaves one live claim and releases it on unmount", async () => {
    const presence = fakePresence();
    const environment = openAppEnvironment({
      storage: new MemoryStorage(),
      detectedLanguages: ["en"],
      presence,
    });
    const id = (await environment.documents.create({ text: "Level", index: true }))!;

    renderDocument(environment, id, "", { strict: true });
    await screen.findByRole("textbox", { name: "Palindrome editor" });
    await waitFor(() => expect(presence.mine.has(id)).toBe(true));

    cleanup();
    await waitFor(() => expect(presence.mine.has(id)).toBe(false));
  });

  test("Edit here anyway claims the document on focus once the other tab lets go", async () => {
    const presence = fakePresence();
    const environment = openAppEnvironment({
      storage: new MemoryStorage(),
      detectedLanguages: ["en"],
      presence,
    });
    const id = (await environment.documents.create({ text: "Level", index: true }))!;
    presence.holdElsewhere(id);

    renderDocument(environment, id);
    fireEvent.click(await screen.findByRole("button", { name: "Edit here anyway" }));
    await screen.findByRole("textbox", { name: "Palindrome editor" });
    expect(presence.mine.has(id)).toBe(false);
    // let the retry listener attach before the focus event
    await act(async () => {});

    presence.releaseElsewhere(id);
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    await waitFor(() => expect(presence.mine.has(id)).toBe(true));
  });

  test("a bfcache restore while another tab owns the document still retries on focus", async () => {
    const presence = fakePresence();
    const environment = openAppEnvironment({
      storage: new MemoryStorage(),
      detectedLanguages: ["en"],
      presence,
    });
    const id = (await environment.documents.create({ text: "Level", index: true }))!;

    renderDocument(environment, id);
    await screen.findByRole("textbox", { name: "Palindrome editor" });
    await waitFor(() => expect(presence.mine.has(id)).toBe(true));

    act(() => {
      window.dispatchEvent(new Event("pagehide"));
    });
    await waitFor(() => expect(presence.mine.has(id)).toBe(false));

    // another tab grabs the document while this page sits in bfcache
    presence.holdElsewhere(id);
    act(() => {
      const event = new Event("pageshow");
      Object.defineProperty(event, "persisted", { value: true });
      window.dispatchEvent(event);
    });
    await waitFor(() => expect(presence.mine.has(id)).toBe(false));
    // let the retry listener attach before the focus event
    await act(async () => {});

    presence.releaseElsewhere(id);
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    await waitFor(() => expect(presence.mine.has(id)).toBe(true));
  });

  test("a missing document releases its claim before showing not found", async () => {
    const presence = fakePresence();
    const environment = openAppEnvironment({
      storage: new MemoryStorage(),
      detectedLanguages: ["en"],
      presence,
    });

    renderDocument(environment, "missing");
    expect(await screen.findByRole("heading", { name: "Document not found" })).not.toBeNull();
    await waitFor(() => expect(presence.mine.has("missing")).toBe(false));
  });
});
