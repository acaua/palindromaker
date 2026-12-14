import { cleanup, render, screen, waitFor } from "@testing-library/react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { afterEach, describe, expect, test } from "vite-plus/test";

import { AppEnvironmentProvider } from "@/components/app-environment-context";
import DocumentPage from "@/components/document-page";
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

  test("a missing document does not mark itself live", async () => {
    const environment = openAppEnvironment({
      storage: new MemoryStorage(),
      detectedLanguages: ["en"],
    });

    renderDocument(environment, "missing");

    expect(await screen.findByRole("heading", { name: "Document not found" })).not.toBeNull();
    expect(liveDocumentId()).toBeNull();
  });
});
