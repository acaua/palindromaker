// AbortSignal.any() is missing in Safari/iOS 16.4–17.3, which are inside the
// app's supported floor (Tailwind 4). The fallback preserves the first abort
// reason and removes its listeners once the combined signal settles.
export const anySignal = (
  signals: readonly AbortSignal[],
  useNative = typeof AbortSignal.any === "function",
): AbortSignal => {
  if (useNative) return AbortSignal.any([...signals]);
  const controller = new AbortController();
  const cleanups: Array<() => void> = [];
  const abort = (reason: unknown) => {
    if (controller.signal.aborted) return;
    controller.abort(reason);
    for (const cleanup of cleanups) cleanup();
  };
  for (const signal of signals) {
    if (signal.aborted) {
      abort(signal.reason);
      break;
    }
    const onAbort = () => abort(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
    cleanups.push(() => signal.removeEventListener("abort", onAbort));
  }
  return controller.signal;
};
