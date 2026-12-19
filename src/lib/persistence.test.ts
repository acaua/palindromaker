import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import type { JSONContent } from "@tiptap/core";

import { localBackend } from "@/lib/content-backend";
import { readConflictCopy, conflictKey } from "@/lib/conflict-recovery";
import { docKey, docRevisionKey, journalKey } from "@/lib/content-keys";
import { testSchema } from "@/test/schema";
import { FailingStorage, MemoryStorage, ThrowingStorage } from "@/test/storages";
import { createPersistence, readStoredDocument } from "./persistence";
import { readRawDocument } from "@/lib/stored-document";

const DOC_ID = "test";
const KEY = docKey(DOC_ID);
const REVISION = docRevisionKey(DOC_ID);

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
const storageEvent = (key = REVISION) => Object.assign(new Event("storage"), { key });

// the backend and the journal/revision are promises; let their microtasks run
const settle = async () => {
  for (let index = 0; index < 4; index += 1) await Promise.resolve();
};

const makePersistence = (
  editor: FakeEditor,
  storage: MemoryStorage | FailingStorage | null = new MemoryStorage(),
  overrides: Partial<Parameters<typeof createPersistence>[1]> = {},
) =>
  createPersistence(editor, {
    backend: localBackend(storage),
    docId: DOC_ID,
    revision: null,
    storage,
    schema: testSchema,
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
  test("returns null without storage, a key, or readable storage", async () => {
    expect(await readStoredDocument(localBackend(null), testSchema, DOC_ID)).toBeNull();
    expect(
      await readStoredDocument(localBackend(new MemoryStorage()), testSchema, DOC_ID),
    ).toBeNull();
    expect(
      await readStoredDocument(localBackend(new ThrowingStorage()), testSchema, DOC_ID),
    ).toBeNull();
  });

  test("rejects malformed, legacy-shaped and schema-invalid data", async () => {
    const broken = new MemoryStorage();
    broken.setItem(KEY, "{");
    expect(await readStoredDocument(localBackend(broken), testSchema, DOC_ID)).toBeNull();

    const legacy = new MemoryStorage();
    legacy.setItem(KEY, JSON.stringify({ type: "doc", content: [{ type: "paragraph" }] }));
    expect(await readStoredDocument(localBackend(legacy), testSchema, DOC_ID)).toBeNull();

    const invalid = new MemoryStorage();
    invalid.setItem(
      KEY,
      JSON.stringify({ version: 1, text: "x", doc: { type: "doc", content: [{ type: "bogus" }] } }),
    );
    expect(await readStoredDocument(localBackend(invalid), testSchema, DOC_ID)).toBeNull();
  });

  test("returns the stored text and doc", async () => {
    const storage = new MemoryStorage();
    storage.setItem(
      KEY,
      JSON.stringify({ version: 2, revision: "rev-1", text: "Ab, ba", doc: docWith("Ab, ba") }),
    );

    expect(await readStoredDocument(localBackend(storage), testSchema, DOC_ID)).toEqual({
      version: 2,
      revision: "rev-1",
      text: "Ab, ba",
      doc: docWith("Ab, ba"),
    });
  });
});

describe("readRawDocument", () => {
  test("returns schema-invalid and unreadable records verbatim without validating", async () => {
    const invalid = new MemoryStorage();
    const invalidRaw = JSON.stringify({
      version: 2,
      revision: "rev-bad",
      text: "x",
      doc: { type: "doc", content: [{ type: "bogus" }] },
    });
    invalid.setItem(KEY, invalidRaw);
    expect(await readStoredDocument(localBackend(invalid), testSchema, DOC_ID)).toBeNull();
    expect(await readRawDocument(localBackend(invalid), DOC_ID)).toBe(invalidRaw);

    const broken = new MemoryStorage();
    broken.setItem(KEY, "{not json");
    expect(await readStoredDocument(localBackend(broken), testSchema, DOC_ID)).toBeNull();
    expect(await readRawDocument(localBackend(broken), DOC_ID)).toBe("{not json");

    expect(await readRawDocument(localBackend(new MemoryStorage()), DOC_ID)).toBeNull();
  });
});

describe("createPersistence", () => {
  test("saves the text and doc after the delay and reports it", async () => {
    const storage = new MemoryStorage();
    const editor = new FakeEditor();
    const onSaved = vi.fn();
    makePersistence(editor, storage, { onSaved });

    editor.emit("update");
    vi.advanceTimersByTime(500);
    await settle();

    expect(JSON.parse(stored(storage) ?? "{}")).toEqual({
      version: 2,
      revision: expect.any(String),
      text: "Ab, ba",
      doc: editor.doc,
    });
    expect(onSaved).toHaveBeenCalledTimes(1);
    // the revision and the journal are the per-document cross-tab/durability
    // markers, not part of the content
    expect(storage.getItem(REVISION)).not.toBeNull();
    expect(storage.getItem(journalKey(DOC_ID))).toBeNull();
  });

  test("a save that cannot finish leaves a recoverable journal", async () => {
    const storage = new MemoryStorage();
    const editor = new FakeEditor();
    const onSaveError = vi.fn();
    makePersistence(editor, storage, {
      onSaveError,
      backend: {
        ...localBackend(storage),
        writeDoc: async () => "failed" as const,
      },
    });

    editor.emit("update");
    vi.advanceTimersByTime(500);
    await settle();

    expect(onSaveError).toHaveBeenCalledTimes(1);
    expect(storage.getItem(REVISION)).toBeNull();
    const journal = JSON.parse(storage.getItem(journalKey(DOC_ID)) ?? "{}") as {
      id?: string;
      stored?: { text?: string };
    };
    expect(journal.id).toBe(DOC_ID);
    expect(journal.stored?.text).toBe("Ab, ba");
  });

  test("an untouched tab adopts another tab's document", async () => {
    const storage = new MemoryStorage();
    const editor = new FakeEditor();
    makePersistence(editor, storage);
    storage.setItem(
      KEY,
      JSON.stringify({ version: 2, revision: "rev-other", text: "Level", doc: docWith("Level") }),
    );

    const events = new EventTarget();
    const persistence = makePersistence(editor, storage, { storageEvents: events });
    events.dispatchEvent(storageEvent());
    await settle();

    expect(editor.applied).toEqual([docWith("Level")]);
    persistence.detach();
  });

  test("typing while an incoming read is pending is not overwritten by it", async () => {
    const storage = new MemoryStorage();
    const editor = new FakeEditor();
    const events = new EventTarget();
    const onConflict = vi.fn();
    const base = localBackend(storage);
    let releaseRead: (() => void) | undefined;
    let deferRead = false;
    const slowRead = {
      ...base,
      readDoc: async (id: string) => {
        if (deferRead) {
          deferRead = false;
          await new Promise<void>((resolve) => {
            releaseRead = resolve;
          });
        }
        return base.readDoc(id);
      },
    };
    const persistence = makePersistence(editor, storage, {
      backend: slowRead,
      storageEvents: events,
      onConflict,
      getText: () => "Local edit",
    });

    storage.setItem(
      KEY,
      JSON.stringify({ version: 2, revision: "rev-other", text: "Other", doc: docWith("Other") }),
    );
    deferRead = true;
    events.dispatchEvent(storageEvent());
    await settle();

    // the user starts typing while the untouched-tab read is still pending
    editor.emit("update");
    await settle();
    releaseRead?.();
    await settle();

    expect(editor.applied).toEqual([]);
    expect(onConflict).not.toHaveBeenCalled();

    // the eventual save conflicts instead of overwriting the other tab
    vi.advanceTimersByTime(500);
    await settle();
    expect(onConflict).toHaveBeenCalledTimes(1);
    expect(readConflictCopy(storage, DOC_ID)?.text).toBe("Local edit");
    expect(JSON.parse(stored(storage) ?? "{}").text).toBe("Other");
    persistence.detach();
  });

  test("an edited tab raises a conflict instead of adopting", async () => {
    const storage = new MemoryStorage();
    const editor = new FakeEditor();
    const events = new EventTarget();
    const onConflict = vi.fn();
    makePersistence(editor, storage, { storageEvents: events, onConflict });

    editor.emit("update");
    storage.setItem(
      KEY,
      JSON.stringify({ version: 2, revision: "rev-other", text: "Level", doc: docWith("Level") }),
    );
    events.dispatchEvent(storageEvent());
    await settle();

    expect(onConflict).toHaveBeenCalledTimes(1);
    expect(editor.applied).toEqual([]);
  });

  test("resolving with theirs adopts; mine overwrites", async () => {
    const storage = new MemoryStorage();
    const editor = new FakeEditor();
    const events = new EventTarget();
    const persistence = makePersistence(editor, storage, { storageEvents: events });
    editor.emit("update");
    storage.setItem(
      KEY,
      JSON.stringify({ version: 2, revision: "rev-other", text: "Level", doc: docWith("Level") }),
    );
    events.dispatchEvent(storageEvent());
    await settle();

    persistence.resolveConflict("theirs");
    await settle();
    expect(editor.applied).toEqual([docWith("Level")]);

    persistence.resolveConflict("mine");
    vi.advanceTimersByTime(500);
    await settle();
    expect(JSON.parse(stored(storage) ?? "{}").doc).toEqual(editor.doc);
  });

  test("a conflicted tab keeps the latest text for recovery", async () => {
    const storage = new MemoryStorage();
    const editor = new FakeEditor();
    const events = new EventTarget();
    let text = "Level";
    makePersistence(editor, storage, { storageEvents: events, getText: () => text });

    editor.emit("update");
    storage.setItem(
      KEY,
      JSON.stringify({ version: 2, revision: "rev-other", text: "Other", doc: docWith("Other") }),
    );
    storage.setItem(REVISION, "other-revision");
    events.dispatchEvent(storageEvent());
    await settle();

    expect(readConflictCopy(storage, DOC_ID)?.text).toBe("Level");

    text = "Level now";
    vi.advanceTimersByTime(500);
    await settle();

    expect(readConflictCopy(storage, DOC_ID)?.text).toBe("Level now");
  });

  test("a resolved conflict clears the recovery copy", async () => {
    const storage = new MemoryStorage();
    const editor = new FakeEditor();
    const events = new EventTarget();
    const persistence = makePersistence(editor, storage, { storageEvents: events });

    editor.emit("update");
    storage.setItem(
      KEY,
      JSON.stringify({ version: 2, revision: "rev-other", text: "Other", doc: docWith("Other") }),
    );
    events.dispatchEvent(storageEvent());
    await settle();
    expect(storage.getItem(conflictKey(DOC_ID))).not.toBeNull();

    persistence.resolveConflict("theirs");
    await settle();
    expect(storage.getItem(conflictKey(DOC_ID))).toBeNull();
  });

  test("keeping mine clears the copy only after the save lands", async () => {
    const storage = new MemoryStorage();
    const editor = new FakeEditor();
    const events = new EventTarget();
    const persistence = makePersistence(editor, storage, {
      storageEvents: events,
      backend: { ...localBackend(storage), writeDoc: async () => "failed" as const },
    });

    editor.emit("update");
    storage.setItem(
      KEY,
      JSON.stringify({ version: 2, revision: "rev-other", text: "Other", doc: docWith("Other") }),
    );
    events.dispatchEvent(storageEvent());
    await settle();

    persistence.resolveConflict("mine");
    vi.advanceTimersByTime(500);
    await settle();
    // the write failed, so the recovery copy must survive
    expect(storage.getItem(conflictKey(DOC_ID))).not.toBeNull();
  });

  test("two tabs saving the same revision produce one winner and one conflict", async () => {
    const storage = new MemoryStorage();
    const first = new FakeEditor();
    const second = new FakeEditor();
    const saved = vi.fn();
    const conflicted = vi.fn();
    const events = new EventTarget();

    makePersistence(first, storage, {
      revision: null,
      getText: () => "one",
      storageEvents: events,
      onSaved: saved,
      onConflict: conflicted,
    });
    makePersistence(second, storage, {
      revision: null,
      getText: () => "two",
      storageEvents: events,
      onSaved: saved,
      onConflict: conflicted,
    });

    first.emit("update");
    second.emit("update");
    vi.advanceTimersByTime(500);
    await settle();

    expect(saved).toHaveBeenCalledTimes(1);
    expect(conflicted).toHaveBeenCalledTimes(1);
    expect(JSON.parse(stored(storage) ?? "{}").text).toBeTruthy();
  });

  test("unmounting flushes a pending save", async () => {
    const storage = new MemoryStorage();
    const editor = new FakeEditor();
    const { detach } = makePersistence(editor, storage);

    editor.emit("update");
    detach();
    await settle();

    expect(stored(storage)).not.toBeNull();
  });

  test("a failing storage is best effort and never throws", async () => {
    const editor = new FakeEditor();
    const onSaveError = vi.fn();
    const { detach } = makePersistence(editor, new FailingStorage(), { onSaveError });

    editor.emit("update");
    expect(() => detach()).not.toThrow();
    await settle();
    expect(onSaveError).toHaveBeenCalled();
  });

  test("null storage is a no-op", () => {
    const editor = new FakeEditor();
    const { detach } = makePersistence(editor, null);
    editor.emit("update");
    detach();
    expect(editor.applied).toEqual([]);
  });
});
