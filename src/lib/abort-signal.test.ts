import { describe, expect, test } from "vite-plus/test";

import { anySignal } from "./abort-signal";

describe("anySignal", () => {
  test("aborts when any input aborts and keeps the first reason", () => {
    const first = new AbortController();
    const second = new AbortController();
    const combined = anySignal([first.signal, second.signal], false);

    second.abort("second");
    expect(combined.aborted).toBe(true);
    expect(combined.reason).toBe("second");
  });

  test("aborts immediately when an input is already aborted", () => {
    const already = AbortSignal.abort("already");
    const pending = new AbortController();
    const combined = anySignal([pending.signal, already], false);

    expect(combined.aborted).toBe(true);
    expect(combined.reason).toBe("already");
  });

  test("uses the native implementation when available", () => {
    const controller = new AbortController();
    const combined = anySignal([controller.signal], true);
    controller.abort("native");
    expect(combined.aborted).toBe(true);
    expect(combined.reason).toBe("native");
  });
});
