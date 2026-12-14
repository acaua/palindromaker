import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";

import { useCommunityClock } from "@/hooks/use-community-clock";
import { COMMUNITY_PACK } from "@/lib/community/challenges";
import { communityStatus, isCommunityPackStale } from "@/lib/community/status";

const challenge293 = COMMUNITY_PACK.challenges.find((challenge) => challenge.number === 293);
if (!challenge293) throw new Error("missing community challenge #293");

const Clock = () => {
  const now = useCommunityClock(COMMUNITY_PACK);
  const status = communityStatus(challenge293, now);
  return (
    <p>
      {status}/{String(isCommunityPackStale(COMMUNITY_PACK, now))}
    </p>
  );
};

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useCommunityClock", () => {
  test("updates status at closesAt and schedules the next boundary", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-13T23:58:00-03:00"));
    render(<Clock />);

    expect(screen.getByText("open/false")).not.toBeNull();

    act(() => {
      vi.advanceTimersByTime(2 * 60_000);
    });

    expect(screen.getByText("closed/false")).not.toBeNull();
  });

  test("turns stale at the nextExpected boundary", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-20T23:59:00-03:00"));
    render(<Clock />);

    expect(screen.getByText("closed/false")).not.toBeNull();

    act(() => {
      vi.advanceTimersByTime(2 * 60_000);
    });

    expect(screen.getByText("closed/true")).not.toBeNull();
  });

  test("refreshes on focus and cleans up its timer", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-13T12:00:00-03:00"));
    const { unmount } = render(<Clock />);

    expect(screen.getByText("open/false")).not.toBeNull();

    act(() => {
      vi.setSystemTime(new Date("2026-12-20T12:00:00-03:00"));
      window.dispatchEvent(new Event("focus"));
    });

    expect(screen.getByText("closed/false")).not.toBeNull();
    expect(vi.getTimerCount()).toBeGreaterThan(0);

    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
