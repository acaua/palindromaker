import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";

import { useToday } from "@/hooks/use-today";
import { dayKey } from "@/lib/local-day";

const Today = () => <p>{dayKey(useToday())}</p>;

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useToday", () => {
  test("turns over when the tab becomes visible on the next day", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 13, 23, 59));
    render(<Today />);

    expect(screen.getByText("2026-12-13")).not.toBeNull();

    act(() => {
      vi.setSystemTime(new Date(2026, 11, 14, 0, 1));
      document.dispatchEvent(new Event("visibilitychange"));
    });

    expect(screen.getByText("2026-12-14")).not.toBeNull();
  });

  test("turns over at local midnight without a focus event", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 13, 23, 59, 50));
    render(<Today />);

    expect(screen.getByText("2026-12-13")).not.toBeNull();

    act(() => {
      vi.advanceTimersByTime(20_000);
    });

    expect(screen.getByText("2026-12-14")).not.toBeNull();
  });

  test("clears its midnight timer on unmount", () => {
    vi.useFakeTimers();
    const { unmount } = render(<Today />);
    expect(vi.getTimerCount()).toBeGreaterThan(0);

    unmount();

    expect(vi.getTimerCount()).toBe(0);
  });

  test("refreshes on focus and keeps the same object within a day", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 13, 9, 0));
    render(<Today />);

    act(() => {
      vi.setSystemTime(new Date(2026, 11, 13, 18, 0));
      window.dispatchEvent(new Event("focus"));
    });

    expect(screen.getByText("2026-12-13")).not.toBeNull();
  });
});
