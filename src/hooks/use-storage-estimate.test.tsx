import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, test, vi } from "vite-plus/test";

import { useStorageEstimate } from "@/hooks/use-storage-estimate";

describe("useStorageEstimate", () => {
  test("reads the browser estimate and hides a missing one", async () => {
    const estimate = vi.fn(async () => ({ usage: 1_500_000, quota: 2_000_000_000 }));
    const { result } = renderHook(() => useStorageEstimate(null, { estimate }));

    await waitFor(() => expect(result.current).toEqual({ usage: 1_500_000, quota: 2_000_000_000 }));

    const missing = renderHook(() => useStorageEstimate(null, undefined));
    expect(missing.result.current).toBeNull();
  });
});
