import { useLayoutEffect } from "react";
import type { RefObject } from "react";

// Keeps a position:fixed panel next to its trigger, above it or below when it
// would not fit, and anchored on scroll and resize. Fixed, so the card's
// overflow-hidden cannot clip it. Written straight to the node: the position
// is layout, not state.
export const useAnchoredPanel = (
  open: boolean,
  triggerRef: RefObject<HTMLElement | null>,
  panelRef: RefObject<HTMLElement | null>,
): void => {
  useLayoutEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    const trigger = triggerRef.current;
    if (!panel || !trigger) return;
    const place = () => {
      const rect = trigger.getBoundingClientRect();
      const margin = 8;
      // right-aligned to the trigger, but never past either screen edge: the
      // challenge banner's trigger sits at the left of a phone
      const right = Math.min(
        window.innerWidth - rect.right,
        window.innerWidth - panel.getBoundingClientRect().width - margin,
      );
      panel.style.right = `${Math.max(margin, right)}px`;
      const fitsAbove = rect.top >= panel.getBoundingClientRect().height + margin;
      if (fitsAbove) {
        panel.style.bottom = `${window.innerHeight - rect.top + margin}px`;
        panel.style.top = "";
      } else {
        panel.style.top = `${rect.bottom + margin}px`;
        panel.style.bottom = "";
      }
      panel.style.visibility = "visible";
    };
    place();
    window.addEventListener("resize", place);
    document.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      document.removeEventListener("scroll", place, true);
    };
  }, [open, panelRef, triggerRef]);
};
