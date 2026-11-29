import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";

import { useCountdown } from "@/hooks/use-countdown";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useCountdown", () => {
  test("counts down from mount and stops at zero", async () => {
    const { result } = renderHook(() => useCountdown(3));

    expect(result.current).toBe(3);
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current).toBe(2);
    await act(async () => {
      vi.advanceTimersByTime(10_000);
    });
    expect(result.current).toBe(0);
  });

  test("an absolute deadline does not restart on remount", async () => {
    const deadline = Date.now() + 30_000;
    const first = renderHook(() => useCountdown(60, deadline));
    expect(first.result.current).toBe(30);
    await act(async () => {
      vi.advanceTimersByTime(10_000);
    });
    expect(first.result.current).toBe(20);
    first.unmount();

    const second = renderHook(() => useCountdown(60, deadline));
    expect(second.result.current).toBe(20);
  });

  test("a new deadline restarts the countdown in place", async () => {
    const first = Date.now() + 30_000;
    const { result, rerender } = renderHook(
      ({ deadline }: { deadline: number }) => useCountdown(60, deadline),
      { initialProps: { deadline: first } },
    );
    expect(result.current).toBe(30);
    await act(async () => {
      vi.advanceTimersByTime(10_000);
    });
    expect(result.current).toBe(20);

    // a second throttle episode begins: no remount, but a fresh count
    rerender({ deadline: Date.now() + 45_000 });
    expect(result.current).toBe(45);
  });

  test("a fresh mount starts over", async () => {
    const first = renderHook(() => useCountdown(60));
    await act(async () => {
      vi.advanceTimersByTime(10_000);
    });
    expect(first.result.current).toBe(50);
    first.unmount();

    const second = renderHook(() => useCountdown(60));
    expect(second.result.current).toBe(60);
    second.unmount();
  });
});
