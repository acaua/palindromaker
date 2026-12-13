import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import type { JSONContent } from "@tiptap/core";

import { useEditorPersistence } from "@/hooks/use-editor-persistence";
import { localBackend } from "@/lib/content-backend";
import { docKey } from "@/lib/documents";
import type { PersistenceEditor } from "@/lib/persistence";
import { testSchema } from "@/test/schema";
import { MemoryStorage } from "@/test/storages";

type Handler = () => void;

class StubEditor implements PersistenceEditor {
  doc: JSONContent = { type: "doc", content: [{ type: "paragraph" }] };
  private listeners = new Map<string, Set<Handler>>();

  commands = {
    setContent: (content: JSONContent): boolean => {
      this.doc = content;
      return true;
    },
  };

  on(event: string, handler: Handler): this {
    let handlers = this.listeners.get(event);
    if (!handlers) {
      handlers = new Set();
      this.listeners.set(event, handlers);
    }
    handlers.add(handler);
    return this;
  }

  off(event: string, handler: Handler): this {
    this.listeners.get(event)?.delete(handler);
    return this;
  }

  getJSON(): JSONContent {
    return this.doc;
  }

  emit(event: string): void {
    // oxlint-disable-next-line unicorn/no-useless-spread
    for (const handler of [...(this.listeners.get(event) ?? [])]) handler();
  }
}

const settle = async () => {
  for (let index = 0; index < 4; index += 1) await Promise.resolve();
};

const savedValue = (storage: MemoryStorage, docId: string) => {
  const raw = storage.getItem(docKey(docId));
  return raw === null ? null : (JSON.parse(raw) as { text: string });
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useEditorPersistence", () => {
  test("does nothing with a null editor", () => {
    const { result } = renderHook(() =>
      useEditorPersistence(null, {
        backend: localBackend(new MemoryStorage()),
        storage: new MemoryStorage(),
        schema: testSchema,
        docId: "doc-1",
        revision: null,
        getText: () => "Ab, ba",
      }),
    );

    expect(result.current.conflict).toBe(false);
  });

  test("saves to the document's own key and reports it", async () => {
    const storage = new MemoryStorage();
    const editor = new StubEditor();
    const onSaved = vi.fn();
    const { unmount } = renderHook(() =>
      useEditorPersistence(editor, {
        backend: localBackend(storage),
        storage,
        schema: testSchema,
        docId: "doc-1",
        revision: null,
        getText: () => "Ab, ba",
        onSaved,
      }),
    );

    await act(async () => {
      editor.emit("update");
      vi.advanceTimersByTime(500);
      await settle();
    });

    expect(savedValue(storage, "doc-1")).toMatchObject({ text: "Ab, ba" });
    expect(onSaved).toHaveBeenCalledTimes(1);
    unmount();
  });

  test("two documents never share a key", async () => {
    const storage = new MemoryStorage();
    const first = new StubEditor();
    const second = new StubEditor();
    const { unmount: unmountFirst } = renderHook(() =>
      useEditorPersistence(first, {
        backend: localBackend(storage),
        storage,
        schema: testSchema,
        docId: "doc-1",
        revision: null,
        getText: () => "one",
      }),
    );
    const { unmount: unmountSecond } = renderHook(() =>
      useEditorPersistence(second, {
        backend: localBackend(storage),
        storage,
        schema: testSchema,
        docId: "doc-2",
        revision: null,
        getText: () => "two",
      }),
    );

    await act(async () => {
      first.emit("update");
      second.emit("update");
      vi.advanceTimersByTime(500);
      await settle();
    });

    expect(savedValue(storage, "doc-1")).toMatchObject({ text: "one" });
    expect(savedValue(storage, "doc-2")).toMatchObject({ text: "two" });
    unmountFirst();
    unmountSecond();
  });

  test("stops listening when unmounted", () => {
    const storage = new MemoryStorage();
    const editor = new StubEditor();
    const { unmount } = renderHook(() =>
      useEditorPersistence(editor, {
        backend: localBackend(storage),
        storage,
        schema: testSchema,
        docId: "doc-1",
        revision: null,
        getText: () => "Ab, ba",
      }),
    );

    unmount();
    editor.emit("update");
    vi.advanceTimersByTime(500);

    expect(storage.getItem(docKey("doc-1"))).toBeNull();
  });
});
