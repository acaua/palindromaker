import { useEffect, useState } from "react";
import type { RefObject } from "react";

// Becomes true once the element has been seen, and stays true: the dictionary
// is a one-shot preload, not a visibility mirror. `rootMargin` starts it just
// before the panel is on screen. Environments without an observer (node, some
// test DOMs) answer true so callers keep their old eager behaviour.
export const useInView = (
  ref: RefObject<Element | null>,
  { enabled = true, rootMargin = "0px" }: { enabled?: boolean; rootMargin?: string } = {},
): boolean => {
  const [inView, setInView] = useState(() => typeof IntersectionObserver === "undefined");

  useEffect(() => {
    if (!enabled || inView) return;
    const node = ref.current;
    if (!node) return;
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        setInView(true);
        observer.disconnect();
      },
      { rootMargin },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [enabled, inView, ref, rootMargin]);

  return inView;
};
