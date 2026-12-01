import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";

import { RetryLine, ThrottledRetry } from "@/components/retry-line";

afterEach(cleanup);

describe("RetryLine", () => {
  test("renders a disabled retry until released", () => {
    const retry = vi.fn();
    render(
      <RetryLine message="Try later" tone="warn" onRetry={retry} retryLabel="Try again" disabled />,
    );

    const button = screen.getByRole("button", { name: "Try again" });
    expect(button.getAttribute("disabled")).toBe("");
    fireEvent.click(button);
    expect(retry).not.toHaveBeenCalled();
  });

  test("calls retry when enabled", () => {
    const retry = vi.fn();
    render(<RetryLine message="Failed" tone="error" onRetry={retry} retryLabel="Try again" />);

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  test("announces the message alone: the retry control stays out of the status region", () => {
    render(<RetryLine message="Failed" tone="error" onRetry={() => {}} retryLabel="Try again" />);

    const status = screen.getByRole("status");
    expect(status.textContent).toBe("Failed");
    const button = screen.getByRole("button", { name: "Try again" });
    expect(status.contains(button)).toBe(false);
  });
});

describe("ThrottledRetry", () => {
  test("ticks its countdown outside the status region and releases at zero", async () => {
    vi.useFakeTimers();
    try {
      render(
        <ThrottledRetry
          throttle={{ cooldownSeconds: 30, retryAt: Date.now() + 30_000 }}
          onRetry={() => {}}
        />,
      );

      // the static throttle message is the one announcement; the label that
      // changes every second lives outside the live region
      const status = screen.getByRole("status");
      expect(status.textContent).toBe("Bluesky is rate-limiting requests. Try again in a moment.");
      const button = screen.getByRole("button", { name: "Try again in 30s" });
      expect(status.contains(button)).toBe(false);
      expect(button.getAttribute("disabled")).toBe("");

      await act(async () => {
        vi.advanceTimersByTime(30_000);
      });

      const released = screen.getByRole("button", { name: "Try again" });
      expect(released.getAttribute("disabled")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
