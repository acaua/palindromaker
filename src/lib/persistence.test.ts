import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import type { JSONContent } from "@tiptap/core";

import { testSchema } from "@/test/schema";
import { FailingStorage, MemoryStorage, ThrowingStorage } from "@/test/storages";
import { createPersistence, readStoredDocument } from "./persistence";

const KEY = "palindromaker:doc:test:v1";

type Handler = () => void;

class FakeEditor {
  doc: JSONContent = { type: "doc", content: [{ type: "paragraph" }] };
  applied: JSONContent[] = [];
  private listeners = new Map<string, Set<Handler>>();

  commands = {
    setContent: (content: JSONContent): boolean => {
      this.doc = content;
      this.applied.push(content);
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

const docWith = (text: string): JSONContent => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const stored = (storage: MemoryStorage) => storage.getItem(KEY);
const storageEvent = (key = KEY) => Object.assign(new Event("storage"), { key });

const makePersistence = (
  editor: FakeEditor,
  storage: MemoryStorage | FailingStorage | null = new MemoryStorage(),
  overrides: Partial<Parameters<typeof createPersistence>[1]> = {},
) =>
  createPersistence(editor, {
    storage,
    schema: testSchema,
    key: KEY,
    getText: () => "Ab, ba",
    storageEvents: new EventTarget(),
    ...overrides,
  });

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("readStoredDocument", () => {
  test("returns null without storage, a key, or readable storage", () => {
    expect(readStoredDocument(null, testSchema, KEY)).toBeNull();
    expect(readStoredDocument(new MemoryStorage(), testSchema, KEY)).toBeNull();
    expect(readStoredDocument(new ThrowingStorage(), testSchema, KEY)).toBeNull();
  });

  test("rejects malformed, legacy-shaped and schema-invalid data", () => {
    const broken = new MemoryStorage();
    broken.setItem(KEY, "{");
    expect(readStoredDocument(broken, testSchema, KEY)).toBeNull();

    const legacy = new MemoryStorage();
    legacy.setItem(KEY, JSON.stringify({ type: "doc", content: [{ type: "paragraph" }] }));
    expect(readStoredDocument(legacy, testSchema, KEY)).toBeNull();

    const invalid = new MemoryStorage();
    invalid.setItem(
      KEY,
      JSON.stringify({ version: 1, text: "x", doc: { type: "doc", content: [{ type: "bogus" }] } }),
    );
    expect(readStoredDocument(invalid, testSchema, KEY)).toBeNull();
  });

  test("returns the stored text and doc", () => {
    const storage = new MemoryStorage();
    storage.setItem(KEY, JSON.stringify({ version: 1, text: "Ab, ba", doc: docWith("Ab, ba") }));

    expect(readStoredDocument(storage, testSchema, KEY)).toEqual({
      version: 1,
      text: "Ab, ba",
      doc: docWith("Ab, ba"),
    });
  });
});

describe("createPersistence", () => {
  test("saves the text and doc after the delay and reports it", () => {
    const storage = new MemoryStorage();
    const editor = new FakeEditor();
    const onSaved = vi.fn();
    makePersistence(editor, storage, { onSaved });

    editor.emit("update");
    vi.advanceTimersByTime(500);

    expect(JSON.parse(stored(storage) ?? "{}")).toEqual({
      version: 1,
      text: "Ab, ba",
      doc: editor.doc,
    });
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  test("an untouched tab adopts another tab's document", () => {
    const storage = new MemoryStorage();
    const editor = new FakeEditor();
    makePersistence(editor, storage);
    storage.setItem(KEY, JSON.stringify({ version: 1, text: "Level", doc: docWith("Level") }));

    const events = new EventTarget();
    const persistence = makePersistence(editor, storage, { storageEvents: events });
    events.dispatchEvent(storageEvent());

    expect(editor.applied).toEqual([docWith("Level")]);
    persistence.detach();
  });

  test("an edited tab raises a conflict instead of adopting", () => {
    const storage = new MemoryStorage();
    const editor = new FakeEditor();
    const events = new EventTarget();
    const onConflict = vi.fn();
    makePersistence(editor, storage, { storageEvents: events, onConflict });

    editor.emit("update");
    storage.setItem(KEY, JSON.stringify({ version: 1, text: "Level", doc: docWith("Level") }));
    events.dispatchEvent(storageEvent());

    expect(onConflict).toHaveBeenCalledTimes(1);
    expect(editor.applied).toEqual([]);
  });

  test("resolving with theirs adopts; mine overwrites", () => {
    const storage = new MemoryStorage();
    const editor = new FakeEditor();
    const events = new EventTarget();
    const persistence = makePersistence(editor, storage, { storageEvents: events });
    editor.emit("update");
    storage.setItem(KEY, JSON.stringify({ version: 1, text: "Level", doc: docWith("Level") }));
    events.dispatchEvent(storageEvent());

    persistence.resolveConflict("theirs");
    expect(editor.applied).toEqual([docWith("Level")]);

    persistence.resolveConflict("mine");
    vi.advanceTimersByTime(500);
    expect(JSON.parse(stored(storage) ?? "{}").doc).toEqual(editor.doc);
  });

  test("unmounting flushes a pending save", () => {
    const storage = new MemoryStorage();
    const editor = new FakeEditor();
    const { detach } = makePersistence(editor, storage);

    editor.emit("update");
    detach();

    expect(stored(storage)).not.toBeNull();
  });

  test("a failing storage is best effort and never throws", () => {
    const editor = new FakeEditor();
    const { detach } = makePersistence(editor, new FailingStorage());

    editor.emit("update");
    expect(() => detach()).not.toThrow();
  });

  test("null storage is a no-op", () => {
    const editor = new FakeEditor();
    const { detach } = makePersistence(editor, null);
    editor.emit("update");
    detach();
    expect(editor.applied).toEqual([]);
  });
});
