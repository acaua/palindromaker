import { act, renderHook } from "@testing-library/react";
import { describe, expect, test, vi } from "vite-plus/test";

import { useInView } from "@/hooks/use-in-view";

// a controllable observer: the global test stub reports immediately, which
// hides the transition this hook exists for
class DeferredIntersectionObserver implements IntersectionObserver {
  static latest: DeferredIntersectionObserver | null = null;

  readonly root: Element | Document | null = null;
  readonly rootMargin: string = "0px";
  readonly scrollMargin: string = "0px";
  readonly thresholds: ReadonlyArray<number> = [];
  readonly disconnect = vi.fn();
  readonly observe = vi.fn();

  private readonly callback: IntersectionObserverCallback;

  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback;
    DeferredIntersectionObserver.latest = this;
  }

  intersect(): void {
    this.callback(
      [
        {
          isIntersecting: true,
          target: document.createElement("div"),
        } as unknown as IntersectionObserverEntry,
      ],
      this,
    );
  }

  unobserve(): void {}

  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

describe("useInView", () => {
  test("starts out of view, flips on the first intersection and stops observing", () => {
    vi.stubGlobal("IntersectionObserver", DeferredIntersectionObserver);
    const ref = { current: document.createElement("div") };

    const { result } = renderHook(() => useInView(ref));
    const observer = DeferredIntersectionObserver.latest!;

    expect(result.current).toBe(false);
    expect(observer.observe).toHaveBeenCalledWith(ref.current);

    act(() => observer.intersect());
    expect(result.current).toBe(true);
    expect(observer.disconnect).toHaveBeenCalled();
  });

  test("without an observer it reports visible, keeping the eager behaviour", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    const ref = { current: document.createElement("div") };

    const { result } = renderHook(() => useInView(ref));

    expect(result.current).toBe(true);
  });
});
