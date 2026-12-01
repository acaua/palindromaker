import { act, render, renderHook } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";

import { useCountdown } from "@/hooks/use-countdown";

// counts its own commits: a countdown that keeps ticking past zero keeps
// bumping the count, one that stalls leaves it frozen
const commits = { count: 0 };
const CountdownProbe = ({ seconds }: { seconds: number }) => {
  useEffect(() => {
    commits.count += 1;
  });
  useCountdown(seconds);
  return null;
};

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

  test("commits stop once the countdown reaches zero", async () => {
    const { unmount } = render(<CountdownProbe seconds={2} />);
    await act(async () => {
      vi.advanceTimersByTime(2_000);
    });
    // the countdown ticked its way down past the mount commit
    expect(commits.count).toBeGreaterThan(1);

    const settled = commits.count;
    await act(async () => {
      vi.advanceTimersByTime(10_000);
    });
    // zero is a stall, not a pulse: no further re-renders
    expect(commits.count).toBe(settled);
    unmount();
  });

  test("a new deadline restarts a countdown that already reached zero", async () => {
    const first = Date.now() + 2_000;
    const { result, rerender } = renderHook(
      ({ deadline }: { deadline: number }) => useCountdown(2, deadline),
      { initialProps: { deadline: first } },
    );
    await act(async () => {
      vi.advanceTimersByTime(3_000);
    });
    expect(result.current).toBe(0);

    // a second episode arrives after the stall: the render-time adoption
    // hands the hook a fresh episode the interval's bail-out must not
    // swallow, and the ticks resume from it
    rerender({ deadline: Date.now() + 20_000 });
    expect(result.current).toBe(20);
    await act(async () => {
      vi.advanceTimersByTime(5_000);
    });
    expect(result.current).toBe(15);
  });
});
