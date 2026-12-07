import { useEffect, useState } from "react";

export interface StorageEstimate {
  usage: number;
  quota: number;
}

export interface StorageEstimator {
  estimate: () => Promise<{ usage?: number; quota?: number }>;
}

// navigator.storage.estimate() is the browser's own approximation for this
// origin (IndexedDB + localStorage + caches); it is absent in some browsers
// and in the test DOM, where the library simply hides the line.
export const useStorageEstimate = (
  revision: unknown = null,
  storage: StorageEstimator | undefined = typeof navigator === "undefined"
    ? undefined
    : (navigator.storage as StorageEstimator | undefined),
): StorageEstimate | null => {
  const [estimate, setEstimate] = useState<StorageEstimate | null>(null);

  useEffect(() => {
    if (!storage || typeof storage.estimate !== "function") return;
    let cancelled = false;
    void storage
      .estimate()
      .then((value) => {
        if (!cancelled) {
          setEstimate({ usage: value.usage ?? 0, quota: value.quota ?? 0 });
        }
      })
      .catch(() => {
        // an estimate is a convenience; the library works without it
      });
    return () => {
      cancelled = true;
    };
  }, [revision, storage]);

  return estimate;
};
