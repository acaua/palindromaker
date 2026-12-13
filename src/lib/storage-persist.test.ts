import { describe, expect, test, vi } from "vite-plus/test";

import { requestPersistentStorage } from "./storage-persist";

describe("requestPersistentStorage", () => {
  test("requests persistence once and reports the browser answer", async () => {
    const persist = vi.fn(async () => true);
    expect(await requestPersistentStorage({ persist })).toBe(true);
    expect(persist).toHaveBeenCalledTimes(1);
  });

  test("a denial is a quiet no-op", async () => {
    expect(await requestPersistentStorage({ persist: async () => false })).toBe(false);
  });

  test("a missing or throwing manager is a quiet no-op", async () => {
    expect(await requestPersistentStorage(null)).toBe(false);
    expect(await requestPersistentStorage({})).toBe(false);
    expect(
      await requestPersistentStorage({
        persist: async () => {
          throw new Error("blocked");
        },
      }),
    ).toBe(false);
  });
});
