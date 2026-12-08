import { useSyncExternalStore } from "react";

// The editor's sidebar breakpoint: keep in step with Tailwind's `xl` and the
// shell's 77rem/25rem rail composition.
export const DOCKED_FINDER_QUERY = "(min-width: 80rem)";

const matchMediaOrNull = (): MediaQueryList | null => {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return null;
  return window.matchMedia(DOCKED_FINDER_QUERY);
};

const subscribe = (onStoreChange: () => void) => {
  const query = matchMediaOrNull();
  if (!query) return () => undefined;
  query.addEventListener("change", onStoreChange);
  return () => query.removeEventListener("change", onStoreChange);
};

const getSnapshot = () => matchMediaOrNull()?.matches ?? false;

// True while the finder is a permanent sidebar (xl and up). Below that it is
// an in-flow panel that the user opens.
export const useDockedFinder = (): boolean =>
  useSyncExternalStore(subscribe, getSnapshot, () => false);
