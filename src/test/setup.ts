import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vite-plus/test";

// Testing Library only registers its own cleanup when vitest globals are
// on; these tests import from "vite-plus/test" instead, so without this
// every render would pile up in the same document.
//
// happy-dom exposes IntersectionObserver but never reports a layout-driven
// intersection. The dictionary preload gates on it, so the stub reports the
// target as visible immediately; tests that need the off-screen state install
// their own never-intersecting stub.
class ImmediateIntersectionObserver implements IntersectionObserver {
  readonly root: Element | Document | null = null;
  readonly rootMargin: string = "0px";
  readonly scrollMargin: string = "0px";
  readonly thresholds: ReadonlyArray<number> = [];

  private readonly callback: IntersectionObserverCallback;

  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback;
  }

  observe(target: Element): void {
    this.callback([{ isIntersecting: true, target } as unknown as IntersectionObserverEntry], this);
  }

  unobserve(): void {}

  disconnect(): void {}

  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", ImmediateIntersectionObserver);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  // window-session state is per window; leave none behind for the next test
  try {
    sessionStorage.clear();
  } catch {
    // some tests install blocked storage doubles
  }
});
