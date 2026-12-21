import { describe, expect, test } from "vite-plus/test";

import { readJson } from "@/lib/storage";
import { windowSessionFor, WINDOW_SESSION_KEY } from "@/lib/window-session";
import { FailingStorage, MemoryStorage, ThrowingStorage } from "@/test/storages";

describe("window session", () => {
  test("reads and writes this window's document pointers", () => {
    const storage = new MemoryStorage();
    const session = windowSessionFor(storage);

    expect(session.read()).toEqual({});
    session.write({ currentDocId: "a", pendingDocId: "a" });
    expect(session.read()).toEqual({ currentDocId: "a", pendingDocId: "a" });
    expect(readJson(storage, WINDOW_SESSION_KEY)).toEqual({ currentDocId: "a", pendingDocId: "a" });

    // a patch leaves untouched keys alone; an empty string clears one
    session.write({ pendingDocId: "" });
    expect(session.read()).toEqual({ currentDocId: "a" });
    session.write({ currentDocId: "" });
    expect(session.read()).toEqual({});
    expect(storage.getItem(WINDOW_SESSION_KEY)).toBeNull();
  });

  test("ignores corrupt or unrecognized stored values", () => {
    const storage = new MemoryStorage();
    const session = windowSessionFor(storage);

    storage.setItem(WINDOW_SESSION_KEY, "{broken");
    expect(session.read()).toEqual({});

    storage.setItem(WINDOW_SESSION_KEY, JSON.stringify({ currentDocId: 42, pendingDocId: "" }));
    expect(session.read()).toEqual({});
  });

  test("degrades quietly when window storage is blocked or missing", () => {
    for (const storage of [null, new ThrowingStorage(), new FailingStorage()]) {
      const session = windowSessionFor(storage);
      expect(() => session.write({ currentDocId: "a" })).not.toThrow();
      expect(session.read()).toEqual({});
    }
  });
});
