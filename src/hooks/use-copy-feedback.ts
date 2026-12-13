import { useCallback, useEffect, useRef, useState } from "react";

import { clipboardOrNull, copyText } from "@/lib/clipboard";

export type CopyFeedback = "idle" | "copied" | "failed";

// The one transient feedback every copy action shares: the hook owns the 2s
// timer and reports both outcomes, so a blocked or rejected write is visible
// instead of silent (clipboard.ts never rejects).
export const useCopyFeedback = () => {
  const [feedback, setFeedback] = useState<CopyFeedback>("idle");
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const copy = useCallback((text: string, onSuccess?: () => void) => {
    void copyText(clipboardOrNull(), text).then((ok) => {
      setFeedback(ok ? "copied" : "failed");
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setFeedback("idle"), 2000);
      if (ok) onSuccess?.();
    });
  }, []);

  return { copied: feedback === "copied", failed: feedback === "failed", copy };
};
