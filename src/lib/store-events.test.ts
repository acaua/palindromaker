import { describe, expect, test, vi } from "vite-plus/test";

import { notifyIndexChanged, onIndexChanged } from "@/lib/store-events";

describe("index events", () => {
  test("notifies subscribers until they unsubscribe", () => {
    const listener = vi.fn();
    const off = onIndexChanged(listener);

    notifyIndexChanged();
    expect(listener).toHaveBeenCalledTimes(1);

    off();
    notifyIndexChanged();
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
