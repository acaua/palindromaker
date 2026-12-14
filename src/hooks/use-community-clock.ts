import { useEffect, useState } from "react";

import { nextCommunityPackBoundary } from "@/lib/community/status";
import type { CommunityPack } from "@/lib/community/types";

// The browser clamps setTimeout to a signed 32-bit delay; a far-future
// challenge date is rescheduled in this many milliseconds instead of firing
// immediately.
const MAX_TIMEOUT = 2_147_483_647;

// The community page's clock: refreshed when any challenge boundary or the
// pack's nextExpected boundary passes, and on focus/visibility so a tab left
// open or a changed system clock does not leave a stale status on screen.
// Not the local-day clock (useToday); community boundaries are São Paulo time.
export const useCommunityClock = (pack: CommunityPack): Date => {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    const refresh = () => {
      const current = new Date();
      setNow((previous) => (previous.getTime() === current.getTime() ? previous : current));
    };

    const schedule = () => {
      if (stopped) return;
      const current = new Date();
      const boundary = nextCommunityPackBoundary(pack, current);
      if (boundary === null) return;
      const delay = Math.max(1, boundary.getTime() - current.getTime());
      timer = setTimeout(
        () => {
          if (stopped) return;
          refresh();
          schedule();
        },
        Math.min(delay, MAX_TIMEOUT),
      );
    };

    const onFocus = () => {
      clearTimeout(timer);
      refresh();
      schedule();
    };
    const onVisibility = () => {
      if (!document.hidden) onFocus();
    };

    schedule();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [pack]);

  return now;
};
