import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import type { JSONContent } from "@tiptap/core";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";

import { AppEnvironmentProvider } from "@/components/app-environment-context";
import { useDocumentSession } from "@/hooks/use-document-session";
import { openAppEnvironment } from "@/lib/app-environment";
import type { AppEnvironment } from "@/lib/app-environment";
import type { DocumentAdapter } from "@/lib/document-session";
import { docKey } from "@/lib/documents";
import type { SessionSeed } from "@/lib/editor-session";
import { textToDoc } from "@/lib/share-link";
import type { VersionKind } from "@/lib/versions";
import { testSchema } from "@/test/schema";
import { MemoryStorage } from "@/test/storages";

const settle = async () => {
  for (let index = 0; index < 12; index += 1) await Promise.resolve();
};

class StubDocument implements DocumentAdapter {
  text: string;
  doc: JSONContent;
  applied: JSONContent[] = [];
  private listeners = new Map<string, Set<() => void>>();

  constructor(text = "Ab, ba") {
    this.text = text;
    this.doc = textToDoc(text);
  }

  getText = (): string => this.text;

  getJSON = (): JSONContent => this.doc;

  setContent = (content: JSONContent): boolean => {
    this.doc = content;
    this.applied.push(content);
    return true;
  };

  on = (event: "update" | "destroy", handler: () => void): this => {
    let handlers = this.listeners.get(event);
    if (!handlers) {
      handlers = new Set();
      this.listeners.set(event, handlers);
    }
    handlers.add(handler);
    return this;
  };

  off = (event: "update" | "destroy", handler: () => void): this => {
    this.listeners.get(event)?.delete(handler);
    return this;
  };

  emit(event: "update" | "destroy"): void {
    // oxlint-disable-next-line unicorn/no-useless-spread
    for (const handler of [...(this.listeners.get(event) ?? [])]) handler();
  }
}

const makeSeed = (overrides: Partial<SessionSeed> = {}): SessionSeed => ({
  docId: "doc-1",
  content: textToDoc("Ab, ba"),
  text: "Ab, ba",
  revision: "",
  mirrorEnabled: false,
  finderOpen: false,
  starred: false,
  indexed: true,
  ...overrides,
});

const savedValue = (storage: MemoryStorage, docId: string) => {
  const raw = storage.getItem(docKey(docId));
  return raw === null ? null : (JSON.parse(raw) as { text: string });
};

const setup = ({
  document: injectedDocument,
  raw,
  seed = makeSeed(),
  storage = new MemoryStorage(),
  environment: injectedEnvironment,
  onSaved,
  onSaveError,
  onCaptured,
  onFailed,
}: {
  document?: DocumentAdapter | null;
  raw?: string;
  seed?: SessionSeed;
  storage?: MemoryStorage;
  environment?: AppEnvironment;
  onSaved?: () => void;
  onSaveError?: () => void;
  onCaptured?: (kind: VersionKind) => void;
  onFailed?: () => void;
} = {}) => {
  const environment =
    injectedEnvironment ?? openAppEnvironment({ storage, detectedLanguages: null });
  const document = injectedDocument === undefined ? new StubDocument() : injectedDocument;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <AppEnvironmentProvider environment={environment}>{children}</AppEnvironmentProvider>
  );
  const view = renderHook(
    ({ doc, text }: { doc: DocumentAdapter | null; text: string }) =>
      useDocumentSession({
        document: doc,
        seed,
        raw: text,
        schema: testSchema,
        onSaved,
        onSaveError,
        onCaptured,
        onFailed,
      }),
    { wrapper, initialProps: { doc: document, text: raw ?? document?.getText() ?? seed.text } },
  );
  return { ...view, environment, document, storage, wrapper };
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useDocumentSession", () => {
  test("does nothing with a null document", () => {
    const { result } = setup({ document: null });

    expect(result.current.session).toBeNull();
    expect(result.current.snapshot.conflict).toBe(false);
    expect(result.current.title).toBe("");
  });

  test("saves to the document's own key and reports it", async () => {
    const storage = new MemoryStorage();
    const document = new StubDocument();
    const onSaved = vi.fn();
    const { result } = setup({ document, storage, onSaved });
    expect(result.current.session).not.toBeNull();

    document.emit("update");
    await act(async () => {
      vi.advanceTimersByTime(500);
      await settle();
    });

    expect(savedValue(storage, "doc-1")).toMatchObject({ text: "Ab, ba" });
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(result.current.session).not.toBeNull();
  });

  test("two documents never share a key", async () => {
    const storage = new MemoryStorage();
    const environment = openAppEnvironment({ storage, detectedLanguages: null });
    const first = new StubDocument("one");
    const second = new StubDocument("two");
    const firstSeed = makeSeed({ docId: "doc-1", text: "one" });
    const secondSeed = makeSeed({ docId: "doc-2", text: "two" });
    const wrappers = ({ children }: { children: ReactNode }) => (
      <AppEnvironmentProvider environment={environment}>{children}</AppEnvironmentProvider>
    );
    const firstHook = renderHook(
      () =>
        useDocumentSession({
          document: first,
          seed: firstSeed,
          raw: first.getText(),
          schema: testSchema,
        }),
      { wrapper: wrappers },
    );
    const secondHook = renderHook(
      () =>
        useDocumentSession({
          document: second,
          seed: secondSeed,
          raw: second.getText(),
          schema: testSchema,
        }),
      { wrapper: wrappers },
    );

    first.emit("update");
    second.emit("update");
    await act(async () => {
      vi.advanceTimersByTime(500);
      await settle();
    });

    expect(savedValue(storage, "doc-1")).toMatchObject({ text: "one" });
    expect(savedValue(storage, "doc-2")).toMatchObject({ text: "two" });
    firstHook.unmount();
    secondHook.unmount();
  });

  test("stops listening when unmounted", async () => {
    const storage = new MemoryStorage();
    const document = new StubDocument();
    const { unmount } = setup({ document, storage });

    await act(async () => {
      unmount();
      document.emit("update");
      vi.advanceTimersByTime(500);
      await settle();
    });

    expect(storage.getItem(docKey("doc-1"))).toBeNull();
  });

  test("changing callback props keeps the same session and uses the latest callback", async () => {
    const storage = new MemoryStorage();
    const environment = openAppEnvironment({ storage, detectedLanguages: null });
    const document = new StubDocument();
    const seed = makeSeed({ indexed: false });
    const firstSaved = vi.fn();
    const secondSaved = vi.fn();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <AppEnvironmentProvider environment={environment}>{children}</AppEnvironmentProvider>
    );
    const view = renderHook(
      ({ onSaved }: { onSaved: () => void }) =>
        useDocumentSession({
          document,
          seed,
          raw: document.getText(),
          schema: testSchema,
          onSaved,
        }),
      { wrapper, initialProps: { onSaved: firstSaved } },
    );
    const firstSession = view.result.current.session;
    expect(firstSession).not.toBeNull();

    act(() => {
      view.result.current.changeTitle("Draft");
    });
    view.rerender({ onSaved: secondSaved });
    expect(view.result.current.session).toBe(firstSession);
    expect(view.result.current.title).toBe("Draft");

    document.emit("update");
    await act(async () => {
      vi.advanceTimersByTime(500);
      await settle();
    });
    expect(secondSaved).toHaveBeenCalledTimes(1);
    expect(firstSaved).not.toHaveBeenCalled();
  });

  test("asks for persistent storage once after the first successful save", async () => {
    const persist = vi.fn(async () => true);
    const descriptor = Object.getOwnPropertyDescriptor(navigator, "storage");
    Object.defineProperty(navigator, "storage", { configurable: true, value: { persist } });
    try {
      const storage = new MemoryStorage();
      const document = new StubDocument();
      setup({ document, storage });

      document.emit("update");
      await act(async () => {
        vi.advanceTimersByTime(500);
        await settle();
      });
      expect(persist).toHaveBeenCalledTimes(1);

      document.emit("update");
      await act(async () => {
        vi.advanceTimersByTime(500);
        await settle();
      });
      expect(persist).toHaveBeenCalledTimes(1);
    } finally {
      if (descriptor) Object.defineProperty(navigator, "storage", descriptor);
      else Reflect.deleteProperty(navigator, "storage");
    }
  });

  test("keeps the title input in React state and writes it through the session", async () => {
    const storage = new MemoryStorage();
    const document = new StubDocument();
    const { result, environment } = setup({ document, storage });

    act(() => {
      result.current.changeTitle("A kept title");
    });
    expect(result.current.title).toBe("A kept title");

    await act(async () => {
      vi.advanceTimersByTime(400);
      await settle();
    });
    expect(environment.documents.meta("doc-1")?.title).toBe("A kept title");
    expect(result.current.snapshot.savedTitle).toBe("A kept title");

    act(() => {
      result.current.changeTitle("  Trimmed  ");
      result.current.commitTitle();
    });
    expect(result.current.title).toBe("Trimmed");
    expect(environment.documents.meta("doc-1")?.title).toBe("Trimmed");
  });

  test("a failed title commit keeps what the user typed", () => {
    const storage = new MemoryStorage();
    const document = new StubDocument();
    const environment = openAppEnvironment({ storage, detectedLanguages: null });
    const failing = {
      ...environment,
      documents: { ...environment.documents, rename: () => null },
    };
    const { result } = setup({ document, environment: failing });

    act(() => {
      result.current.changeTitle("Still typing");
      result.current.commitTitle();
    });

    expect(result.current.title).toBe("Still typing");
    expect(failing.documents.meta("doc-1")).toBeNull();
  });

  test("records the opened library reading as a baseline", async () => {
    const storage = new MemoryStorage();
    const document = new StubDocument("Level");
    const { environment } = setup({
      document,
      storage,
      seed: makeSeed({ text: "Level", indexed: true }),
    });

    await act(async () => {
      await settle();
    });

    const entries = (await environment.versions.read("doc-1")).state.entries;
    expect(entries.map((entry) => entry.text)).toEqual(["Level"]);
  });

  test("raw text changes drive idle version capture", async () => {
    const storage = new MemoryStorage();
    const document = new StubDocument("");
    const seed = makeSeed({ text: "", indexed: false });
    const { rerender, environment } = setup({
      document,
      storage,
      seed,
      raw: "",
    });
    document.text = "guitar";
    rerender({ doc: document, text: "guitar" });
    await act(async () => {
      vi.advanceTimersByTime(5000);
      await settle();
    });

    const entries = (await environment.versions.read("doc-1")).state.entries;
    expect(entries.map((entry) => entry.text)).toEqual(["guitar"]);
    expect(entries[0]?.kind).toBe("auto");
  });

  test("a null-storage harness still gives the title and snapshot", () => {
    const environment = openAppEnvironment({ storage: null, detectedLanguages: null });
    const document = new StubDocument();
    const { result } = setup({
      document,
      environment,
      seed: makeSeed({ revision: "", indexed: false }),
    });

    expect(result.current.session).not.toBeNull();
    expect(result.current.snapshot.recoveryCopy).toBeNull();
  });
});
