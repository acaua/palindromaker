import { useEffect, useState } from "react";

import { dayKey } from "@/lib/local-day";

// The current local day, refreshed when the page becomes visible or focused.
// A tab left open overnight used to keep yesterday's date and prompt until a
// reload; a same-day focus is a no-op, so this does not cause needless
// renders.
export const useToday = (): Date => {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const refresh = () => {
      setNow((previous) => (dayKey(previous) === dayKey(new Date()) ? previous : new Date()));
    };
    const onVisibility = () => {
      if (!document.hidden) refresh();
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return now;
};
