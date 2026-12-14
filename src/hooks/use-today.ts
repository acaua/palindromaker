import { useEffect, useState } from "react";

import { dayKey } from "@/lib/local-day";

// The current local day, refreshed when the page becomes visible or focused,
// and at the next local midnight even if the tab stays visible and focused.
// The timeout is recomputed after every fire so a clock change or a missed
// timer does not accumulate drift. A same-day refresh is a no-op.
export const useToday = (): Date => {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      setNow((previous) => (dayKey(previous) === dayKey(new Date()) ? previous : new Date()));
    };
    const scheduleMidnight = () => {
      const current = new Date();
      const next = new Date(
        current.getFullYear(),
        current.getMonth(),
        current.getDate() + 1,
        0,
        0,
        1,
      );
      timer = setTimeout(
        () => {
          refresh();
          scheduleMidnight();
        },
        Math.max(1000, next.getTime() - current.getTime()),
      );
    };
    const onVisibility = () => {
      if (!document.hidden) refresh();
    };
    scheduleMidnight();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return now;
};
