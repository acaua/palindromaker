import { describe, expect, test } from "vite-plus/test";

import { docLockName, presenceFor } from "@/lib/tab-presence";

// A minimal Web Locks stand-in: exclusive locks by name, ifAvailable, and the
// snapshot query. Only what tab-presence uses.
class FakeLocks {
  private held = new Map<string, { release: () => void; promise: Promise<void> }>();

  constructor(private readonly failQuery = false) {}

  has(name: string): boolean {
    return this.held.has(name);
  }

  request(
    name: string,
    options: { ifAvailable?: boolean } | ((lock: Lock | null) => unknown),
    maybeCallback?: (lock: Lock | null) => unknown,
  ): Promise<unknown> {
    const callback = typeof options === "function" ? options : maybeCallback!;
    const ifAvailable = typeof options === "object" && options?.ifAvailable === true;
    const existing = this.held.get(name);
    if (existing) {
      if (ifAvailable) return Promise.resolve(callback(null));
      return existing.promise.then(() => this.request(name, options, maybeCallback));
    }
    let resolveHeld!: () => void;
    const promise = new Promise<void>((done) => {
      resolveHeld = done;
    });
    const holder: { record?: { promise: Promise<void>; release: () => void } } = {};
    const release = () => {
      if (this.held.get(name) === holder.record) {
        this.held.delete(name);
        resolveHeld();
      }
    };
    holder.record = { promise, release };
    this.held.set(name, holder.record);
    const lock = { name, mode: "exclusive" } as Lock;
    return Promise.resolve(callback(lock)).finally(() => release());
  }

  async query(): Promise<{ held: Array<{ name?: string; mode?: string }>; pending: [] }> {
    if (this.failQuery) throw new Error("no query");
    return {
      held: [...this.held.keys()].map((name) => ({ name, mode: "exclusive" })),
      pending: [],
    };
  }
}

const asLockManager = (fake: FakeLocks): LockManager => fake as unknown as LockManager;

// the browser processes a release asynchronously, after the holding callback
// settles; tests let those microtasks run before reading the lock state
const tick = async () => {
  for (let index = 0; index < 8; index += 1) await Promise.resolve();
};

describe("tab presence", () => {
  test("claims a document, recognises its own claim, and releases it", async () => {
    const fake = new FakeLocks();
    const presence = presenceFor(asLockManager(fake));

    const release = await presence.claim("doc");
    expect(release).not.toBeNull();
    expect(fake.has(docLockName("doc"))).toBe(true);
    // this tab's own claim is not "live elsewhere"
    expect(await presence.isLiveElsewhere("doc")).toBe(false);

    release?.();
    await tick();
    expect(fake.has(docLockName("doc"))).toBe(false);
  });

  test("a claim right after a release waits for the browser to free the lock", async () => {
    const fake = new FakeLocks();
    const presence = presenceFor(asLockManager(fake));

    const first = await presence.claim("doc");
    first?.();
    const second = await presence.claim("doc");
    expect(second).not.toBeNull();
    expect(fake.has(docLockName("doc"))).toBe(true);
    second?.();
    await tick();
    expect(fake.has(docLockName("doc"))).toBe(false);
  });

  test("a claim held by another tab fails and reads as live elsewhere", async () => {
    const fake = new FakeLocks();
    const tabA = presenceFor(asLockManager(fake));
    const tabB = presenceFor(asLockManager(fake));

    const held = await tabA.claim("doc");
    expect(held).not.toBeNull();
    expect(await tabB.claim("doc")).toBeNull();
    expect(await tabB.isLiveElsewhere("doc")).toBe(true);
    expect(await tabA.isLiveElsewhere("doc")).toBe(false);

    held?.();
    await tick();
    expect(await tabB.claim("doc")).not.toBeNull();
    expect(await tabB.isLiveElsewhere("doc")).toBe(false);
  });

  test("claiming the same document again in one tab shares the lock", async () => {
    const fake = new FakeLocks();
    const tabA = presenceFor(asLockManager(fake));
    const tabB = presenceFor(asLockManager(fake));

    const first = await tabA.claim("doc");
    const second = await tabA.claim("doc");
    expect(second).not.toBeNull();
    expect(await tabB.claim("doc")).toBeNull();

    first?.();
    // still held by the second claim, and a duplicate release is a no-op
    first?.();
    await tick();
    expect(fake.has(docLockName("doc"))).toBe(true);
    expect(await tabB.claim("doc")).toBeNull();

    second?.();
    await tick();
    expect(fake.has(docLockName("doc"))).toBe(false);
    expect(await tabB.claim("doc")).not.toBeNull();
  });

  test("concurrent claims in one tab both succeed and release together", async () => {
    const fake = new FakeLocks();
    const tabA = presenceFor(asLockManager(fake));
    const tabB = presenceFor(asLockManager(fake));

    const [first, second] = await Promise.all([tabA.claim("doc"), tabA.claim("doc")]);
    expect(first).not.toBeNull();
    expect(second).not.toBeNull();
    expect(await tabB.isLiveElsewhere("doc")).toBe(true);

    first?.();
    await tick();
    expect(fake.has(docLockName("doc"))).toBe(true);
    second?.();
    await tick();
    expect(fake.has(docLockName("doc"))).toBe(false);
  });

  test("without Web Locks a claim always succeeds and nothing is live elsewhere", async () => {
    const none = presenceFor(null);
    const release = await none.claim("doc");
    expect(typeof release).toBe("function");
    expect(await none.isLiveElsewhere("doc")).toBe(false);
  });

  test("a failing query reads as not live elsewhere", async () => {
    const presence = presenceFor(asLockManager(new FakeLocks(true)));
    expect(await presence.isLiveElsewhere("doc")).toBe(false);
  });
});
