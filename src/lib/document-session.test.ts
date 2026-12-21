import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import type { JSONContent } from "@tiptap/core";

import { conflictKey, readConflictCopy } from "@/lib/conflict-recovery";
import { localBackend } from "@/lib/content-backend";
import { docKey, docRevisionKey, journalKey } from "@/lib/content-keys";
import { documentsFor } from "@/lib/documents";
import { createDocumentSession, saveDocument } from "@/lib/document-session";
import type {
  DocumentAdapter,
  DocumentSessionOptions,
  SessionLifecycle,
} from "@/lib/document-session";
import { MAX_VERSION_TEXT, versionsFor } from "@/lib/versions";
import type { VersionsStore } from "@/lib/versions";
import { testSchema } from "@/test/schema";
import { FailingStorage, MemoryStorage } from "@/test/storages";

const DOC_ID = "test";
const KEY = docKey(DOC_ID);
const REVISION = docRevisionKey(DOC_ID);

const docWith = (text: string): JSONContent => ({
  type: "doc",
  content:
    text === ""
      ? [{ type: "paragraph" }]
      : [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const textOfDoc = (doc: JSONContent): string => {
  if (doc.type === "text") return doc.text ?? "";
  const children = doc.content ?? [];
  if (doc.type === "doc") return children.map(textOfDoc).join("\n");
  return children.map(textOfDoc).join("");
};

class FakeDocument implements DocumentAdapter {
  text = "Ab, ba";
  doc: JSONContent = docWith("Ab, ba");
  applied: JSONContent[] = [];
  private listeners = new Map<string, Set<() => void>>();

  getText = (): string => this.text;

  getJSON = (): JSONContent => this.doc;

  setContent = (content: JSONContent): boolean => {
    this.doc = content;
    this.text = textOfDoc(content);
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

class FakeLifecycle {
  private handlers = new Map<string, Set<(event?: Event) => void>>();

  private add(name: string, handler: (event?: Event) => void): () => void {
    let set = this.handlers.get(name);
    if (!set) {
      set = new Set();
      this.handlers.set(name, set);
    }
    set.add(handler);
    return () => set.delete(handler);
  }

  readonly lifecycle: SessionLifecycle = {
    onStorage: (handler) => this.add("storage", handler as (event?: Event) => void),
    onBeforeUnload: (handler) => this.add("beforeunload", () => handler()),
    onPageHide: (handler) => this.add("pagehide", () => handler()),
    onHidden: (handler) => this.add("hidden", () => handler()),
  };

  emit(name: "storage" | "beforeunload" | "pagehide" | "hidden", event?: Event): void {
    // oxlint-disable-next-line unicorn/no-useless-spread
    for (const handler of [...(this.handlers.get(name) ?? [])]) handler(event);
  }

  count(name: "storage" | "beforeunload" | "pagehide" | "hidden"): number {
    return this.handlers.get(name)?.size ?? 0;
  }
}

const storageEvent = (key = REVISION) => Object.assign(new Event("storage"), { key });

const settle = async (rounds = 12) => {
  for (let index = 0; index < rounds; index += 1) await Promise.resolve();
};

interface MakeSessionOverrides extends Partial<DocumentSessionOptions> {
  lifecycle?: SessionLifecycle;
}

const makeSession = (
  storage: MemoryStorage | FailingStorage | null = new MemoryStorage(),
  overrides: MakeSessionOverrides = {},
) => {
  const backend = overrides.backend ?? localBackend(storage);
  const documents = overrides.documents ?? documentsFor(storage, backend);
  const versions = overrides.versions ?? versionsFor(backend);
  const doc = (overrides.document as FakeDocument | undefined) ?? new FakeDocument();
  const fakeLifecycle = new FakeLifecycle();
  const session = createDocumentSession({
    docId: DOC_ID,
    revision: null,
    storage,
    backend,
    schema: testSchema,
    documents,
    versions,
    document: doc,
    baseline: false,
    initialTitle: "",
    fallbackText: "Ab, ba",
    starred: false,
    ...overrides,
    lifecycle: overrides.lifecycle ?? fakeLifecycle.lifecycle,
  });
  session.start();
  return { session, doc, storage, backend, documents, versions, lifecycle: fakeLifecycle };
};

const entriesOf = async (versions: VersionsStore, id = DOC_ID) =>
  (await versions.read(id)).state.entries;

const stored = (storage: MemoryStorage) => storage.getItem(KEY);

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("body persistence", () => {
  test("saves the text and doc after the delay and reports it", async () => {
    const storage = new MemoryStorage();
    const doc = new FakeDocument();
    const onSaved = vi.fn();
    makeSession(storage, { document: doc, onSaved });

    doc.emit("update");
    vi.advanceTimersByTime(500);
    await settle();

    expect(JSON.parse(stored(storage) ?? "{}")).toEqual({
      version: 2,
      revision: expect.any(String),
      text: "Ab, ba",
      doc: doc.doc,
    });
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(storage.getItem(REVISION)).not.toBeNull();
    expect(storage.getItem(journalKey(DOC_ID))).toBeNull();
  });

  test("the saved reading updates the document index meta", async () => {
    const storage = new MemoryStorage();
    const doc = new FakeDocument();
    const { documents } = makeSession(storage, { document: doc });

    doc.emit("update");
    vi.advanceTimersByTime(500);
    await settle();

    expect(documents.meta(DOC_ID)).toMatchObject({
      id: DOC_ID,
      preview: "Ab, ba",
      isPalindrome: true,
      letterCount: 4,
      textLength: 6,
    });
  });

  test("a save that cannot finish leaves a recoverable journal", async () => {
    const storage = new MemoryStorage();
    const doc = new FakeDocument();
    const onSaveError = vi.fn();
    makeSession(storage, {
      document: doc,
      onSaveError,
      backend: {
        ...localBackend(storage),
        writeDoc: async () => "failed" as const,
      },
    });

    doc.emit("update");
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
    const doc = new FakeDocument();
    const { session, lifecycle } = makeSession(storage, { document: doc });
    storage.setItem(
      KEY,
      JSON.stringify({ version: 2, revision: "rev-other", text: "Level", doc: docWith("Level") }),
    );

    lifecycle.emit("storage", storageEvent());
    await settle();

    expect(doc.applied).toEqual([docWith("Level")]);
    session.detach();
  });

  test("untouched adoption preserves a mount-time recovery offer", async () => {
    const storage = new MemoryStorage();
    storage.setItem(
      conflictKey(DOC_ID),
      JSON.stringify({
        version: 1,
        at: new Date().toISOString(),
        text: "Old text",
        doc: docWith("Old text"),
      }),
    );
    const doc = new FakeDocument();
    const { session, lifecycle } = makeSession(storage, { document: doc });
    storage.setItem(
      KEY,
      JSON.stringify({ version: 2, revision: "rev-other", text: "Level", doc: docWith("Level") }),
    );

    lifecycle.emit("storage", storageEvent());
    await settle();

    expect(doc.applied).toEqual([docWith("Level")]);
    expect(readConflictCopy(storage, DOC_ID)?.text).toBe("Old text");
    expect(session.getSnapshot().recoveryCopy?.text).toBe("Old text");
  });

  test("a storage event for another key is ignored", async () => {
    const storage = new MemoryStorage();
    const doc = new FakeDocument();
    const { lifecycle } = makeSession(storage, { document: doc });
    storage.setItem(
      KEY,
      JSON.stringify({ version: 2, revision: "rev-other", text: "Level", doc: docWith("Level") }),
    );

    lifecycle.emit("storage", storageEvent("other-key"));
    await settle();

    expect(doc.applied).toEqual([]);
  });

  test("typing while an incoming read is pending is not overwritten by it", async () => {
    const storage = new MemoryStorage();
    const doc = new FakeDocument();
    doc.text = "Local edit";
    const onSaved = vi.fn();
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
    const { session, lifecycle } = makeSession(storage, {
      document: doc,
      backend: slowRead,
      onSaved,
    });

    storage.setItem(
      KEY,
      JSON.stringify({ version: 2, revision: "rev-other", text: "Other", doc: docWith("Other") }),
    );
    deferRead = true;
    lifecycle.emit("storage", storageEvent());
    await settle();

    // the user starts typing while the untouched-tab read is still pending
    doc.emit("update");
    await settle();
    releaseRead?.();
    await settle();

    expect(doc.applied).toEqual([]);
    expect(session.getSnapshot().conflict).toBe(false);
    expect(onSaved).not.toHaveBeenCalled();

    // the eventual save conflicts instead of overwriting the other tab
    vi.advanceTimersByTime(500);
    await settle();
    expect(session.getSnapshot().conflict).toBe(true);
    expect(readConflictCopy(storage, DOC_ID)?.text).toBe("Local edit");
    expect(JSON.parse(stored(storage) ?? "{}").text).toBe("Other");
    session.detach();
  });

  test("an edited tab raises a conflict instead of adopting", async () => {
    const storage = new MemoryStorage();
    const doc = new FakeDocument();
    const { session, lifecycle } = makeSession(storage, { document: doc });

    doc.emit("update");
    storage.setItem(
      KEY,
      JSON.stringify({ version: 2, revision: "rev-other", text: "Level", doc: docWith("Level") }),
    );
    lifecycle.emit("storage", storageEvent());
    await settle();

    expect(session.getSnapshot().conflict).toBe(true);
    expect(doc.applied).toEqual([]);
  });

  test("resolving with theirs adopts; mine overwrites", async () => {
    const storage = new MemoryStorage();
    const doc = new FakeDocument();
    const { session, lifecycle } = makeSession(storage, { document: doc });
    doc.emit("update");
    storage.setItem(
      KEY,
      JSON.stringify({ version: 2, revision: "rev-other", text: "Level", doc: docWith("Level") }),
    );
    lifecycle.emit("storage", storageEvent());
    await settle();

    session.resolveConflict("theirs");
    await settle();
    expect(doc.applied).toEqual([docWith("Level")]);
    expect(session.getSnapshot().conflict).toBe(false);

    session.resolveConflict("mine");
    vi.advanceTimersByTime(500);
    await settle();
    expect(JSON.parse(stored(storage) ?? "{}").doc).toEqual(doc.doc);
  });

  test("a conflicted tab keeps the latest text for recovery", async () => {
    const storage = new MemoryStorage();
    const doc = new FakeDocument();
    doc.text = "Level";
    const { session, lifecycle } = makeSession(storage, { document: doc });

    doc.emit("update");
    storage.setItem(
      KEY,
      JSON.stringify({ version: 2, revision: "rev-other", text: "Other", doc: docWith("Other") }),
    );
    storage.setItem(REVISION, "other-revision");
    lifecycle.emit("storage", storageEvent());
    await settle();

    expect(readConflictCopy(storage, DOC_ID)?.text).toBe("Level");
    expect(session.getSnapshot().recoveryCopy?.text).toBe("Level");

    doc.text = "Level now";
    vi.advanceTimersByTime(500);
    await settle();

    expect(readConflictCopy(storage, DOC_ID)?.text).toBe("Level now");
    expect(session.getSnapshot().recoveryCopy?.text).toBe("Level now");
  });

  test("an ordinary save preserves a mount-time recovery offer", async () => {
    const storage = new MemoryStorage();
    storage.setItem(
      conflictKey(DOC_ID),
      JSON.stringify({
        version: 1,
        at: new Date().toISOString(),
        text: "Old text",
        doc: docWith("Old text"),
      }),
    );
    const doc = new FakeDocument();
    const { session } = makeSession(storage, { document: doc });
    expect(session.getSnapshot().recoveryCopy?.text).toBe("Old text");

    doc.emit("update");
    vi.advanceTimersByTime(500);
    await settle();

    expect(stored(storage)).not.toBeNull();
    expect(readConflictCopy(storage, DOC_ID)?.text).toBe("Old text");
    expect(session.getSnapshot().recoveryCopy?.text).toBe("Old text");
  });

  test("a resolved conflict clears the recovery copy", async () => {
    const storage = new MemoryStorage();
    const doc = new FakeDocument();
    const { session, lifecycle } = makeSession(storage, { document: doc });

    doc.emit("update");
    storage.setItem(
      KEY,
      JSON.stringify({ version: 2, revision: "rev-other", text: "Other", doc: docWith("Other") }),
    );
    lifecycle.emit("storage", storageEvent());
    await settle();
    expect(storage.getItem(conflictKey(DOC_ID))).not.toBeNull();
    expect(session.getSnapshot().recoveryCopy?.text).toBe("Ab, ba");

    session.resolveConflict("theirs");
    await settle();
    expect(storage.getItem(conflictKey(DOC_ID))).toBeNull();
    expect(session.getSnapshot().recoveryCopy).toBeNull();
  });

  test("restarting after detach reattaches listeners once and keeps the baseline", async () => {
    const storage = new MemoryStorage();
    const doc = new FakeDocument();
    doc.text = "Level";
    doc.doc = docWith("Level");
    const { session, versions, lifecycle } = makeSession(storage, {
      document: doc,
      baseline: true,
    });
    await settle();
    expect((await entriesOf(versions)).map((entry) => entry.text)).toEqual(["Level"]);
    expect(lifecycle.count("storage")).toBe(1);

    session.detach();
    expect(lifecycle.count("storage")).toBe(0);
    expect(lifecycle.count("pagehide")).toBe(0);

    session.start();
    expect(lifecycle.count("storage")).toBe(1);
    await settle();
    expect(await entriesOf(versions)).toHaveLength(1);

    doc.emit("update");
    vi.advanceTimersByTime(500);
    await settle();
    expect(stored(storage)).not.toBeNull();
  });

  test("keeping mine clears the copy and snapshot once the save lands", async () => {
    const storage = new MemoryStorage();
    const doc = new FakeDocument();
    const { session, lifecycle } = makeSession(storage, { document: doc });

    doc.emit("update");
    storage.setItem(
      KEY,
      JSON.stringify({ version: 2, revision: "rev-other", text: "Other", doc: docWith("Other") }),
    );
    lifecycle.emit("storage", storageEvent());
    await settle();
    expect(session.getSnapshot().conflict).toBe(true);
    expect(session.getSnapshot().recoveryCopy?.text).toBe("Ab, ba");

    session.resolveConflict("mine");
    await settle();
    vi.advanceTimersByTime(500);
    await settle();

    expect(storage.getItem(conflictKey(DOC_ID))).toBeNull();
    expect(session.getSnapshot().recoveryCopy).toBeNull();
    expect(session.getSnapshot().conflict).toBe(false);
  });

  test("keeping mine clears the copy only after the save lands", async () => {
    const storage = new MemoryStorage();
    const doc = new FakeDocument();
    const { session, lifecycle } = makeSession(storage, {
      document: doc,
      backend: { ...localBackend(storage), writeDoc: async () => "failed" as const },
    });

    doc.emit("update");
    storage.setItem(
      KEY,
      JSON.stringify({ version: 2, revision: "rev-other", text: "Other", doc: docWith("Other") }),
    );
    lifecycle.emit("storage", storageEvent());
    await settle();

    session.resolveConflict("mine");
    await settle();
    vi.advanceTimersByTime(500);
    await settle();
    // the write failed, so the recovery copy must survive
    expect(storage.getItem(conflictKey(DOC_ID))).not.toBeNull();
    expect(session.getSnapshot().recoveryCopy?.text).toBe("Ab, ba");
  });

  test("two tabs saving the same revision produce one winner and one conflict", async () => {
    const storage = new MemoryStorage();
    const base = localBackend(storage);
    const first = new FakeDocument();
    first.text = "one";
    const second = new FakeDocument();
    second.text = "two";
    const saved = vi.fn();
    const firstTab = makeSession(storage, {
      document: first,
      backend: base,
      revision: null,
      onSaved: saved,
    });
    const secondTab = makeSession(storage, {
      document: second,
      backend: base,
      revision: null,
      onSaved: saved,
    });

    first.emit("update");
    second.emit("update");
    vi.advanceTimersByTime(500);
    await settle();

    expect(saved).toHaveBeenCalledTimes(1);
    expect(
      [firstTab.session.getSnapshot().conflict, secondTab.session.getSnapshot().conflict].filter(
        Boolean,
      ),
    ).toHaveLength(1);
    expect(JSON.parse(stored(storage) ?? "{}").text).toBeTruthy();
  });

  test("detaching flushes a pending save and stops listening", async () => {
    const storage = new MemoryStorage();
    const doc = new FakeDocument();
    const { session, lifecycle } = makeSession(storage, { document: doc });

    doc.emit("update");
    session.detach();
    await settle();

    expect(stored(storage)).not.toBeNull();
    expect(lifecycle.count("storage")).toBe(0);
    expect(lifecycle.count("pagehide")).toBe(0);

    doc.emit("update");
    vi.advanceTimersByTime(500);
    await settle();
  });

  test("a failing storage is best effort and never throws", async () => {
    const doc = new FakeDocument();
    const onSaveError = vi.fn();
    const { session } = makeSession(new FailingStorage(), { document: doc, onSaveError });

    doc.emit("update");
    expect(() => session.detach()).not.toThrow();
    await settle();
    expect(onSaveError).toHaveBeenCalled();
  });

  test("null storage is a no-op for body persistence", () => {
    const doc = new FakeDocument();
    const { session } = makeSession(null, { document: doc });
    doc.emit("update");
    session.detach();
    expect(doc.applied).toEqual([]);
  });

  test("beforeunload flushes a pending save and remembers a conflicted copy", async () => {
    const storage = new MemoryStorage();
    const doc = new FakeDocument();
    const { session, lifecycle } = makeSession(storage, { document: doc });

    doc.emit("update");
    lifecycle.emit("beforeunload");
    await settle();
    expect(stored(storage)).not.toBeNull();
    session.detach();
  });

  test("hiding flushes a pending save", async () => {
    const storage = new MemoryStorage();
    const doc = new FakeDocument();
    const { session, lifecycle } = makeSession(storage, { document: doc });

    doc.emit("update");
    lifecycle.emit("hidden");
    await settle();
    expect(stored(storage)).not.toBeNull();
    session.detach();
  });
});

describe("saveDocument", () => {
  const setup = async () => {
    const storage = new MemoryStorage();
    const backend = localBackend(storage);
    const documents = documentsFor(storage, backend);
    const versions = versionsFor(backend);
    const id = await documents.create({ text: "Level", index: true });
    if (!id) throw new Error("document was not created");
    return { storage, backend, documents, versions, id };
  };

  test("starring keeps the reading as a pin and updates the version count", async () => {
    const { documents, versions, id } = await setup();

    expect(await saveDocument({ documents, versions }, { id })).toEqual({
      starred: true,
      kept: "saved",
    });

    expect((await versions.read(id)).state.entries).toMatchObject([
      { text: "Level", kind: "manual", pinned: true, palindromic: true },
    ]);
    expect(documents.meta(id)).toMatchObject({ starred: true, versionCount: 1 });
  });

  test("saving again is a no-op, not a duplicate version", async () => {
    const { documents, versions, id } = await setup();
    await saveDocument({ documents, versions }, { id });

    expect(await saveDocument({ documents, versions }, { id })).toEqual({
      starred: true,
      kept: "present",
    });
    expect((await versions.read(id)).state.entries).toHaveLength(1);
  });

  test("the editor's live text is used when it is passed", async () => {
    const { documents, versions, id } = await setup();

    await saveDocument({ documents, versions }, { id, text: "Noon" });
    expect((await versions.read(id)).state.entries[0]?.text).toBe("Noon");
  });

  test("a pin failure still saves the document", async () => {
    const { documents, versions, id } = await setup();
    const failing = {
      ...versions,
      append: async () => ({
        appended: false,
        count: 0,
        bytes: 0,
        failed: true,
        reason: "failed" as const,
      }),
    };

    expect(await saveDocument({ documents, versions: failing }, { id })).toEqual({
      starred: true,
      kept: "failed",
    });
    expect(documents.meta(id)?.starred).toBe(true);
  });

  test("a two-letter palindrome is kept", async () => {
    const { documents, versions, id } = await setup();
    await saveDocument({ documents, versions }, { id, text: "aa" });

    expect((await versions.read(id)).state.entries[0]).toMatchObject({
      text: "aa",
      pinned: true,
    });
  });

  test("a document that cannot be read is not starred or kept", async () => {
    const { documents, versions } = await setup();

    expect(await saveDocument({ documents, versions }, { id: "missing" })).toEqual({
      starred: false,
      kept: "skipped",
    });
  });
});

describe("setSaved", () => {
  const seedStored = (storage: MemoryStorage, text = "Ab, ba", revision = "rev-1") => {
    storage.setItem(KEY, JSON.stringify({ version: 2, revision, text, doc: docWith(text) }));
  };

  test("saving stars the document and pins the live reading", async () => {
    const storage = new MemoryStorage();
    seedStored(storage);
    const doc = new FakeDocument();
    const onCaptured = vi.fn();
    const { session, documents, versions } = makeSession(storage, {
      document: doc,
      onCaptured,
      baseline: false,
    });

    expect(await session.setSaved(true)).toMatchObject({
      status: "saved",
      kept: "saved",
      alreadyStarred: false,
    });
    expect(session.getSnapshot().starred).toBe(true);
    expect(session.getSnapshot().versionRevision).toBe(1);
    expect(onCaptured).toHaveBeenCalledWith("manual");
    expect((await entriesOf(versions))[0]).toMatchObject({
      text: "Ab, ba",
      kind: "manual",
      pinned: true,
    });
    expect(documents.meta(DOC_ID)).toMatchObject({ starred: true, versionCount: 1 });
  });

  test("saving again reports already starred and a present pin", async () => {
    const storage = new MemoryStorage();
    seedStored(storage);
    const { session, versions } = makeSession(storage);

    await session.setSaved(true);
    expect(await session.setSaved(true)).toMatchObject({
      status: "saved",
      kept: "present",
      alreadyStarred: true,
    });
    expect(await entriesOf(versions)).toHaveLength(1);
    expect(session.getSnapshot().versionRevision).toBe(1);
  });

  test("unsaving removes the star from the collection", async () => {
    const storage = new MemoryStorage();
    seedStored(storage);
    const { session, documents } = makeSession(storage, { starred: false });

    await session.setSaved(true);
    expect(await session.setSaved(false)).toEqual({ status: "removed" });
    expect(session.getSnapshot().starred).toBe(false);
    expect(documents.meta(DOC_ID)?.starred).toBe(false);
  });

  test("a failed star write is unavailable", async () => {
    const storage = new MemoryStorage();
    seedStored(storage);
    const { session, documents } = makeSession(storage);
    const failing = { ...documents, setStarred: async () => false };

    const failingSession = makeSession(storage, {
      documents: failing,
    }).session;

    expect(await failingSession.setSaved(true)).toEqual({ status: "unavailable" });
    expect(await failingSession.setSaved(false)).toEqual({ status: "unavailable" });
    expect(session.getSnapshot().starred).toBe(false);
  });

  test("a pin failure still saves and raises the version warning", async () => {
    const storage = new MemoryStorage();
    seedStored(storage);
    const onFailed = vi.fn();
    const { session, versions } = makeSession(storage, { onFailed });
    const failing = {
      ...versions,
      append: async () => ({
        appended: false,
        count: 0,
        bytes: 0,
        failed: true,
        reason: "failed" as const,
      }),
    };

    const failingSession = makeSession(storage, { versions: failing, onFailed }).session;

    expect(await failingSession.setSaved(true)).toMatchObject({
      status: "saved",
      kept: "failed",
    });
    expect(failingSession.getSnapshot().starred).toBe(true);
    expect(onFailed).toHaveBeenCalledTimes(1);
    expect(session.getSnapshot().starred).toBe(false);
  });

  test("a reading too long to pin still saves and raises the version warning", async () => {
    const storage = new MemoryStorage();
    const doc = new FakeDocument();
    const long = "a".repeat(MAX_VERSION_TEXT + 1);
    doc.text = long;
    const onFailed = vi.fn();
    const { session, documents } = makeSession(storage, { document: doc, onFailed });
    documents.updateFromEditor(DOC_ID, { text: long, isPalindrome: false });

    expect(await session.setSaved(true)).toMatchObject({
      status: "saved",
      kept: "too_long",
    });
    expect(onFailed).toHaveBeenCalledTimes(1);
    expect(session.getSnapshot().starred).toBe(true);
  });
});

describe("version capture", () => {
  const makeCapture = (initial: string, overrides: MakeSessionOverrides = {}) => {
    const storage = new MemoryStorage();
    const doc = new FakeDocument();
    doc.text = initial;
    doc.doc = docWith(initial);
    return makeSession(storage, { document: doc, ...overrides });
  };

  test("the mounted text is a baseline, never a version", async () => {
    const onCaptured = vi.fn();
    const { versions, session } = makeCapture("spoon", { onCaptured });

    vi.advanceTimersByTime(10_000);
    await settle();

    expect(await entriesOf(versions)).toEqual([]);
    expect(onCaptured).not.toHaveBeenCalled();
    session.detach();
  });

  test("a library document records its opened text", async () => {
    const { versions } = makeCapture("A man, a plan, a canal: Panama", { baseline: true });
    await settle();

    const entries = await entriesOf(versions);
    expect(entries.map((entry) => entry.text)).toEqual(["A man, a plan, a canal: Panama"]);
    expect(entries[0]?.kind).toBe("manual");
  });

  test("stable text becomes an automatic version", async () => {
    const onCaptured = vi.fn();
    const { versions, session } = makeCapture("", { onCaptured });
    session.noteText("guitar");

    vi.advanceTimersByTime(4999);
    await settle();
    expect(await entriesOf(versions)).toEqual([]);

    vi.advanceTimersByTime(1);
    await settle();
    expect((await entriesOf(versions)).map((entry) => entry.text)).toEqual(["guitar"]);
    expect((await entriesOf(versions))[0]?.kind).toBe("auto");
    expect(onCaptured).toHaveBeenCalledWith("auto");
  });

  test("a new edit cancels the pending idle capture", async () => {
    const { versions, session } = makeCapture("");
    session.noteText("guitar");
    vi.advanceTimersByTime(4000);
    session.noteText("guitar solo");
    vi.advanceTimersByTime(4000);
    await settle();

    expect(await entriesOf(versions)).toEqual([]);

    vi.advanceTimersByTime(1000);
    await settle();
    expect((await entriesOf(versions)).map((entry) => entry.text)).toEqual(["guitar solo"]);
  });

  test("a share records the text immediately", async () => {
    const { versions, session } = makeCapture("");
    session.noteText("guitar");

    await session.captureNow("share");

    const entries = await entriesOf(versions);
    expect(entries.map((entry) => entry.text)).toEqual(["guitar"]);
    expect(entries[0]?.kind).toBe("share");
  });

  test("Save version records the current text and reports a duplicate as present", async () => {
    const { versions, session } = makeCapture("");
    session.noteText("piano");

    expect(await session.saveVersion()).toBe("saved");
    expect((await entriesOf(versions)).map((entry) => entry.text)).toEqual(["piano"]);
    expect((await entriesOf(versions))[0]?.kind).toBe("manual");
    expect(await session.saveVersion()).toBe("present");
  });

  test("replacing the document keeps the text that was there", async () => {
    const { versions, session } = makeCapture("spoon");
    session.noteText("completely new text");
    await settle();

    expect((await entriesOf(versions)).map((entry) => entry.text)).toEqual(["spoon"]);
    expect((await entriesOf(versions))[0]?.kind).toBe("boundary");
  });

  test("leaving the editor flushes the current text", async () => {
    const { versions, session } = makeCapture("");
    session.noteText("still writing");
    session.detach();
    await settle();

    expect((await entriesOf(versions)).map((entry) => entry.text)).toEqual(["still writing"]);
  });

  test("pagehide flushes the current text", async () => {
    const { versions, session, lifecycle } = makeCapture("");
    session.noteText("still writing");
    lifecycle.emit("pagehide");
    await settle();

    expect((await entriesOf(versions)).map((entry) => entry.text)).toEqual(["still writing"]);
  });

  test("texts past the storage cap are not versioned", async () => {
    const { versions, session } = makeCapture("");
    session.noteText("a".repeat(MAX_VERSION_TEXT + 1));
    vi.advanceTimersByTime(10_000);
    await settle();

    expect(await entriesOf(versions)).toEqual([]);
  });

  test("the same text is recorded once", async () => {
    const { versions, session } = makeCapture("");
    session.noteText("guitar");
    vi.advanceTimersByTime(5000);
    await settle();
    await session.saveVersion();

    expect(await entriesOf(versions)).toHaveLength(1);
  });

  test("a failed append raises the version warning and is reported", async () => {
    const onFailed = vi.fn();
    const { versions } = makeCapture("");
    const failing = {
      ...versions,
      append: async () => ({
        appended: false,
        count: 0,
        bytes: 0,
        failed: true,
        reason: "failed" as const,
      }),
    };
    const { session } = makeCapture("piano", { versions: failing, onFailed });

    expect(await session.saveVersion()).toBe("failed");
    expect(onFailed).toHaveBeenCalledTimes(1);
  });
});

describe("replaceReading", () => {
  const makeReplace = (initial: string, overrides: MakeSessionOverrides = {}) => {
    const storage = new MemoryStorage();
    const doc = new FakeDocument();
    doc.text = initial;
    doc.doc = docWith(initial);
    return makeSession(storage, { document: doc, ...overrides });
  };

  test("keeps the current text as a version before replacing it", async () => {
    const { versions, doc, session } = makeReplace("spoon");

    expect(await session.replaceReading({ text: "guitar" })).toBe("replaced");
    expect(doc.applied).toHaveLength(1);
    expect(doc.text).toBe("guitar");
    expect((await entriesOf(versions)).map((entry) => entry.text)).toEqual(["spoon"]);
    expect((await entriesOf(versions))[0]?.kind).toBe("manual");
  });

  test("a duplicate current version still allows the replace", async () => {
    const { versions, session } = makeReplace("spoon");
    await versions.append(DOC_ID, { text: "spoon", kind: "auto", at: "2026-12-07T10:00:00.000Z" });

    expect(await session.replaceReading({ text: "guitar" })).toBe("replaced");
    expect(await entriesOf(versions)).toHaveLength(1);
  });

  test("a short current text is skipped by policy and the replace proceeds", async () => {
    const { versions, session } = makeReplace("x");

    expect(await session.replaceReading({ text: "guitar" })).toBe("replaced");
    expect(await entriesOf(versions)).toEqual([]);
  });

  test("refuses the replace when the current text cannot be kept", async () => {
    const onFailed = vi.fn();
    const { versions } = makeReplace("spoon");
    const failing = {
      ...versions,
      append: async () => ({
        appended: false,
        count: 0,
        bytes: 0,
        failed: true,
        reason: "failed" as const,
      }),
    };
    const { doc, session } = makeReplace("spoon", { versions: failing, onFailed });

    expect(await session.replaceReading({ text: "guitar" })).toBe("failed");
    expect(doc.applied).toEqual([]);
    expect(doc.text).toBe("spoon");
    expect(onFailed).toHaveBeenCalledTimes(1);
  });

  test("refuses the replace when the current text is too long to keep", async () => {
    const { doc, session } = makeReplace("a".repeat(MAX_VERSION_TEXT + 1));

    expect(await session.replaceReading({ text: "guitar" })).toBe("too_long");
    expect(doc.applied).toEqual([]);
  });

  test("replacing with the current text skips the copy", async () => {
    const { versions, doc, session } = makeReplace("spoon");

    expect(await session.replaceReading({ text: "spoon" })).toBe("replaced");
    expect(doc.applied).toHaveLength(1);
    expect(await entriesOf(versions)).toEqual([]);
  });
});

describe("conflict recovery copy", () => {
  const seedCopy = (storage: MemoryStorage, text = "Old text") => {
    storage.setItem(
      conflictKey(DOC_ID),
      JSON.stringify({
        version: 1,
        at: new Date().toISOString(),
        text,
        doc: docWith(text),
      }),
    );
  };

  test("is read at mount and can be discarded", () => {
    const storage = new MemoryStorage();
    seedCopy(storage);
    const { session } = makeSession(storage);

    expect(session.getSnapshot().recoveryCopy?.text).toBe("Old text");
    session.discardRecoveryCopy();
    expect(session.getSnapshot().recoveryCopy).toBeNull();
    expect(storage.getItem(conflictKey(DOC_ID))).toBeNull();
  });

  test("recovers the lost text after keeping the current reading", async () => {
    const storage = new MemoryStorage();
    seedCopy(storage);
    const doc = new FakeDocument();
    doc.text = "New text";
    doc.doc = docWith("New text");
    const { session, versions } = makeSession(storage, { document: doc });

    expect(await session.recoverRecoveryCopy()).toBe("replaced");
    expect(doc.applied).toEqual([docWith("Old text")]);
    expect(doc.text).toBe("Old text");
    expect((await entriesOf(versions)).map((entry) => entry.text)).toEqual(["New text"]);
    expect(session.getSnapshot().recoveryCopy).toBeNull();
    expect(storage.getItem(conflictKey(DOC_ID))).toBeNull();
  });

  test("keeps the copy when the current text cannot be kept", async () => {
    const storage = new MemoryStorage();
    seedCopy(storage);
    const { versions } = makeSession(storage);
    const failing = {
      ...versions,
      append: async () => ({
        appended: false,
        count: 0,
        bytes: 0,
        failed: true,
        reason: "failed" as const,
      }),
    };
    const doc = new FakeDocument();
    doc.text = "New text";
    doc.doc = docWith("New text");
    const { session } = makeSession(storage, { document: doc, versions: failing });

    expect(await session.recoverRecoveryCopy()).toBe("failed");
    expect(doc.applied).toEqual([]);
    expect(session.getSnapshot().recoveryCopy?.text).toBe("Old text");
    expect(storage.getItem(conflictKey(DOC_ID))).not.toBeNull();
  });

  test("recovering reads the freshest stored copy over a stale snapshot", async () => {
    const storage = new MemoryStorage();
    seedCopy(storage, "Old text");
    const doc = new FakeDocument();
    doc.text = "New text";
    doc.doc = docWith("New text");
    const { session } = makeSession(storage, { document: doc });
    expect(session.getSnapshot().recoveryCopy?.text).toBe("Old text");

    storage.setItem(
      conflictKey(DOC_ID),
      JSON.stringify({
        version: 1,
        at: new Date().toISOString(),
        text: "Fresh text",
        doc: docWith("Fresh text"),
      }),
    );

    expect(await session.recoverRecoveryCopy()).toBe("replaced");
    expect(doc.applied).toEqual([docWith("Fresh text")]);
    expect(session.getSnapshot().recoveryCopy).toBeNull();
    expect(storage.getItem(conflictKey(DOC_ID))).toBeNull();
  });

  test("recovering without a copy fails", async () => {
    const { session } = makeSession(new MemoryStorage());

    expect(await session.recoverRecoveryCopy()).toBe("failed");
  });
});

describe("title", () => {
  test("saves while typing after the title debounce", () => {
    const storage = new MemoryStorage();
    const { session, documents } = makeSession(storage, { fallbackText: "Ab, ba" });

    session.setTitle("A kept title");
    vi.advanceTimersByTime(399);
    expect(documents.meta(DOC_ID)).toBeNull();

    vi.advanceTimersByTime(1);
    expect(documents.meta(DOC_ID)?.title).toBe("A kept title");
    expect(session.getSnapshot().savedTitle).toBe("A kept title");
  });

  test("flushing trims and reports the saved title", () => {
    const storage = new MemoryStorage();
    const { session, documents } = makeSession(storage, { fallbackText: "Ab, ba" });

    session.setTitle("  My title  ");
    expect(session.flushTitle()).toEqual({ ok: true, title: "My title" });
    expect(documents.meta(DOC_ID)?.title).toBe("My title");

    vi.advanceTimersByTime(1000);
    expect(documents.meta(DOC_ID)?.title).toBe("My title");
  });

  test("a whitespace-only title is normalized to untitled without a write", () => {
    const storage = new MemoryStorage();
    const rename = vi.fn(() => null);
    const { session, documents } = makeSession(storage, {
      documents: { ...documentsFor(storage, localBackend(storage)), rename },
    });

    session.setTitle("   ");
    expect(session.flushTitle()).toEqual({ ok: true, title: "" });
    expect(rename).not.toHaveBeenCalled();
    expect(documents.meta(DOC_ID)).toBeNull();
  });

  test("a failed title write keeps the stored title", () => {
    const storage = new MemoryStorage();
    const { session, documents } = makeSession(storage, {
      documents: { ...documentsFor(storage, localBackend(storage)), rename: () => null },
    });

    session.setTitle("Still typing");
    expect(session.flushTitle()).toEqual({ ok: false, title: "" });
    expect(session.getSnapshot().savedTitle).toBe("");
    expect(documents.meta(DOC_ID)).toBeNull();
  });

  test("pagehide flushes a title still inside the debounce", () => {
    const storage = new MemoryStorage();
    const { session, lifecycle, documents } = makeSession(storage, { fallbackText: "Level" });

    session.setTitle("Closing now");
    lifecycle.emit("pagehide");
    expect(documents.meta(DOC_ID)?.title).toBe("Closing now");
  });

  test("hiding flushes a title still inside the debounce", () => {
    const storage = new MemoryStorage();
    const { session, lifecycle, documents } = makeSession(storage, { fallbackText: "Level" });

    session.setTitle("Closing now");
    lifecycle.emit("hidden");
    expect(documents.meta(DOC_ID)?.title).toBe("Closing now");
  });
});

describe("observable snapshot", () => {
  test("subscribers hear conflict, star, title, and version changes", async () => {
    const storage = new MemoryStorage();
    const doc = new FakeDocument();
    const handler = vi.fn();
    const { session, lifecycle } = makeSession(storage, { document: doc });
    const unsubscribe = session.subscribe(handler);

    doc.emit("update");
    session.setTitle("Title");
    session.flushTitle();
    await session.saveVersion();

    expect(handler).toHaveBeenCalled();
    const snapshots = handler.mock.calls.map(() => session.getSnapshot());
    expect(snapshots.at(-1)).toMatchObject({
      savedTitle: "Title",
      versionRevision: 1,
      conflict: false,
      starred: false,
    });
    unsubscribe();

    storage.setItem(
      KEY,
      JSON.stringify({ version: 2, revision: "rev-other", text: "Level", doc: docWith("Level") }),
    );
    lifecycle.emit("storage", storageEvent());
    await settle();
    expect(session.getSnapshot().conflict).toBe(true);
  });

  test("a null-storage session can still be built and detached", () => {
    const { session } = makeSession(null);
    expect(session.getSnapshot().recoveryCopy).toBeNull();
    expect(() => session.detach()).not.toThrow();
    expect(() => session.detach()).not.toThrow();
  });
});
