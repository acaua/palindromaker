import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import type { JSONContent } from "@tiptap/core";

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
    onBeforeUnload: (handler) => this.add("beforeunload", () => handler()),
    onPageHide: (handler) => this.add("pagehide", () => handler()),
    onHidden: (handler) => this.add("hidden", () => handler()),
  };

  emit(name: "beforeunload" | "pagehide" | "hidden", event?: Event): void {
    // oxlint-disable-next-line unicorn/no-useless-spread
    for (const handler of [...(this.handlers.get(name) ?? [])]) handler(event);
  }

  count(name: "beforeunload" | "pagehide" | "hidden"): number {
    return this.handlers.get(name)?.size ?? 0;
  }
}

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

  test("a save that loses the revision race forks the text into a new draft copy", async () => {
    const storage = new MemoryStorage();
    const doc = new FakeDocument();
    doc.text = "Local edit";
    doc.doc = docWith("Local edit");
    const onForked = vi.fn();
    const { session, documents } = makeSession(storage, { document: doc, onForked });
    // another tab advanced the record after this session opened
    storage.setItem(
      KEY,
      JSON.stringify({ version: 2, revision: "rev-other", text: "Other", doc: docWith("Other") }),
    );
    session.setTitle("My doc");

    doc.emit("update");
    vi.advanceTimersByTime(500);
    await settle(60);

    expect(onForked).toHaveBeenCalledTimes(1);
    const newId = onForked.mock.calls[0]![0] as string;
    expect(newId).not.toBe(DOC_ID);
    // the winner's record is untouched and this tab's text is a new draft
    expect(JSON.parse(stored(storage) ?? "{}").text).toBe("Other");
    expect(documents.meta(newId)).toMatchObject({
      id: newId,
      title: "My doc (copy)",
      preview: "Local edit",
      starred: false,
    });
    expect(await documents.readText(newId)).toBe("Local edit");
    expect(storage.getItem(journalKey(newId))).toBeNull();

    // once moved, the session no longer writes to the old record
    doc.text = "After fork";
    doc.doc = docWith("After fork");
    doc.emit("update");
    vi.advanceTimersByTime(500);
    await settle(60);
    expect(onForked).toHaveBeenCalledTimes(1);
    expect(JSON.parse(stored(storage) ?? "{}").text).toBe("Other");
    session.detach();
  });

  test("text typed while the copy is being written is carried into the copy", async () => {
    const storage = new MemoryStorage();
    const doc = new FakeDocument();
    doc.text = "First";
    doc.doc = docWith("First");
    const baseDocuments = documentsFor(storage, localBackend(storage));
    let releaseCopy!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseCopy = resolve;
    });
    let copyStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      copyStarted = resolve;
    });
    const slowDocuments = {
      ...baseDocuments,
      createCopy: async (options: Parameters<typeof baseDocuments.createCopy>[0]) => {
        copyStarted();
        await gate;
        return baseDocuments.createCopy(options);
      },
    };
    const onForked = vi.fn();
    const { session } = makeSession(storage, {
      document: doc,
      documents: slowDocuments,
      onForked,
    });
    storage.setItem(
      KEY,
      JSON.stringify({ version: 2, revision: "rev-other", text: "Other", doc: docWith("Other") }),
    );

    doc.emit("update");
    vi.advanceTimersByTime(500);
    await started;

    doc.text = "Second";
    doc.doc = docWith("Second");
    releaseCopy();
    await settle(60);

    expect(onForked).toHaveBeenCalledTimes(1);
    const newId = onForked.mock.calls[0]![0] as string;
    expect(await slowDocuments.readText(newId)).toBe("Second");
    expect(slowDocuments.meta(newId)?.preview).toBe("Second");
    session.detach();
  });

  test("a fork that cannot write a copy warns and the next save retries it", async () => {
    const storage = new MemoryStorage();
    const doc = new FakeDocument();
    doc.text = "Local edit";
    doc.doc = docWith("Local edit");
    const baseDocuments = documentsFor(storage, localBackend(storage));
    let failNext = true;
    const onSaveError = vi.fn();
    const onForked = vi.fn();
    const flakyDocuments = {
      ...baseDocuments,
      createCopy: async (options: Parameters<typeof baseDocuments.createCopy>[0]) => {
        if (failNext) {
          failNext = false;
          return null;
        }
        return baseDocuments.createCopy(options);
      },
    };
    const { session } = makeSession(storage, {
      document: doc,
      documents: flakyDocuments,
      onSaveError,
      onForked,
    });
    storage.setItem(
      KEY,
      JSON.stringify({ version: 2, revision: "rev-other", text: "Other", doc: docWith("Other") }),
    );

    doc.emit("update");
    vi.advanceTimersByTime(500);
    await settle(60);
    expect(onSaveError).toHaveBeenCalledTimes(1);
    expect(onForked).not.toHaveBeenCalled();

    doc.emit("update");
    vi.advanceTimersByTime(500);
    await settle(60);
    expect(onForked).toHaveBeenCalledTimes(1);
    session.detach();
  });

  test("a failed fork retries when the page hides or unloads without another edit", async () => {
    for (const event of ["hidden", "beforeunload"] as const) {
      const storage = new MemoryStorage();
      const doc = new FakeDocument();
      doc.text = "Local edit";
      doc.doc = docWith("Local edit");
      const baseDocuments = documentsFor(storage, localBackend(storage));
      let failNext = true;
      const onSaveError = vi.fn();
      const onForked = vi.fn();
      const flakyDocuments = {
        ...baseDocuments,
        createCopy: async (options: Parameters<typeof baseDocuments.createCopy>[0]) => {
          if (failNext) {
            failNext = false;
            return null;
          }
          return baseDocuments.createCopy(options);
        },
      };
      const { session, lifecycle } = makeSession(storage, {
        document: doc,
        documents: flakyDocuments,
        onSaveError,
        onForked,
      });
      storage.setItem(
        KEY,
        JSON.stringify({ version: 2, revision: "rev-other", text: "Other", doc: docWith("Other") }),
      );

      doc.emit("update");
      vi.advanceTimersByTime(500);
      await settle(60);
      expect(onSaveError).toHaveBeenCalledTimes(1);
      expect(onForked).not.toHaveBeenCalled();

      // no further edit: leading the page retries the fork
      lifecycle.emit(event);
      await settle(60);
      expect(onForked).toHaveBeenCalledTimes(1);
      const newId = onForked.mock.calls[0]![0] as string;
      expect(await flakyDocuments.readText(newId)).toBe("Local edit");
      session.detach();
    }
  });

  test("nothing but the body save touches the old record while a fork is pending", async () => {
    const storage = new MemoryStorage();
    const doc = new FakeDocument();
    doc.text = "Local edit";
    doc.doc = docWith("Local edit");
    const baseDocuments = documentsFor(storage, localBackend(storage));
    let failNext = true;
    const onSaveError = vi.fn();
    const onForked = vi.fn();
    const flakyDocuments = {
      ...baseDocuments,
      createCopy: async (options: Parameters<typeof baseDocuments.createCopy>[0]) => {
        if (failNext) {
          failNext = false;
          return null;
        }
        return baseDocuments.createCopy(options);
      },
    };
    const { session, versions } = makeSession(storage, {
      document: doc,
      documents: flakyDocuments,
      onSaveError,
      onForked,
    });
    storage.setItem(
      KEY,
      JSON.stringify({ version: 2, revision: "rev-other", text: "Other", doc: docWith("Other") }),
    );

    doc.emit("update");
    vi.advanceTimersByTime(500);
    await settle(60);
    expect(onSaveError).toHaveBeenCalledTimes(1);
    expect(onForked).not.toHaveBeenCalled();

    // the fork is pending: title, versions, star and restore all stay off the
    // old record; only the draft changes
    expect(await session.saveVersion()).toBe("skipped");
    expect(await session.captureNow("share")).toBe("skipped");
    expect(await session.setSaved(true)).toEqual({ status: "unavailable" });
    expect(await session.replaceReading({ text: "Replaced" })).toBe("failed");
    session.setTitle("Renamed");
    expect(session.flushTitle()).toEqual({ ok: true, title: "" });
    expect(await entriesOf(versions)).toEqual([]);
    expect(flakyDocuments.meta(DOC_ID)).toBeNull();
    expect(JSON.parse(stored(storage) ?? "{}").text).toBe("Other");

    // typing only schedules the body save; the idle version timer must not
    // capture into the old timeline, and the save retries the fork
    doc.text = "Local edit 2";
    doc.doc = docWith("Local edit 2");
    doc.emit("update");
    session.noteText("Local edit 2");
    vi.advanceTimersByTime(500);
    await settle(80);
    vi.advanceTimersByTime(5000);
    await settle(20);

    expect(onForked).toHaveBeenCalledTimes(1);
    const newId = onForked.mock.calls[0]![0] as string;
    expect(await flakyDocuments.readText(newId)).toBe("Local edit 2");
    expect(flakyDocuments.meta(newId)?.title).toBe("Renamed (copy)");
    expect(flakyDocuments.meta(DOC_ID)).toBeNull();
    expect(await entriesOf(versions)).toEqual([]);
    expect(JSON.parse(stored(storage) ?? "{}").text).toBe("Other");
    session.detach();
  });

  test("two tabs saving the same revision produce one winner and one fork", async () => {
    const storage = new MemoryStorage();
    const backend = localBackend(storage);
    const first = new FakeDocument();
    first.text = "one";
    first.doc = docWith("one");
    const second = new FakeDocument();
    second.text = "two";
    second.doc = docWith("two");
    const saved = vi.fn();
    const forked = vi.fn();
    const firstTab = makeSession(storage, {
      document: first,
      backend,
      revision: null,
      onSaved: saved,
      onForked: forked,
    });
    const secondTab = makeSession(storage, {
      document: second,
      backend,
      revision: null,
      onSaved: saved,
      onForked: forked,
    });

    first.emit("update");
    second.emit("update");
    vi.advanceTimersByTime(500);
    await settle(80);

    expect(saved).toHaveBeenCalledTimes(1);
    expect(forked).toHaveBeenCalledTimes(1);
    const winner = JSON.parse(stored(storage) ?? "{}").text as string;
    expect(["one", "two"]).toContain(winner);
    const loserText = winner === "one" ? "two" : "one";
    const copyId = forked.mock.calls[0]![0] as string;
    expect(await firstTab.documents.readText(copyId)).toBe(loserText);
    expect(firstTab.documents.meta(copyId)?.starred).toBe(false);
    firstTab.session.detach();
    secondTab.session.detach();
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

    session.detach();
    expect(lifecycle.count("pagehide")).toBe(0);

    session.start();
    await settle();
    expect(await entriesOf(versions)).toHaveLength(1);

    doc.emit("update");
    vi.advanceTimersByTime(500);
    await settle();
    expect(stored(storage)).not.toBeNull();
  });

  test("detaching flushes a pending save and stops listening", async () => {
    const storage = new MemoryStorage();
    const doc = new FakeDocument();
    const { session, lifecycle } = makeSession(storage, { document: doc });

    doc.emit("update");
    session.detach();
    await settle();

    expect(stored(storage)).not.toBeNull();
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

  test("beforeunload flushes a pending save", async () => {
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
  test("subscribers hear star, title, and version changes", async () => {
    const storage = new MemoryStorage();
    const doc = new FakeDocument();
    const handler = vi.fn();
    const { session } = makeSession(storage, { document: doc });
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
      starred: false,
    });
    unsubscribe();
  });

  test("a null-storage session can still be built and detached", () => {
    const { session } = makeSession(null);
    expect(() => session.detach()).not.toThrow();
    expect(() => session.detach()).not.toThrow();
  });
});
