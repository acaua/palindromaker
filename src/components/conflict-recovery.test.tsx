import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";

import ConflictRecovery from "@/components/conflict-recovery";

afterEach(cleanup);

describe("ConflictRecovery", () => {
  test("offers the lost text back and can be dismissed", () => {
    const onRecover = vi.fn();
    const onDiscard = vi.fn();
    const at = new Date(Date.now() - 60_000).toISOString();
    render(<ConflictRecovery at={at} onRecover={onRecover} onDiscard={onDiscard} />);

    expect(screen.getByRole("alert").textContent).toContain("text from another tab");
    expect(screen.getByText("1 minute ago").getAttribute("dateTime")).toBe(at);

    fireEvent.click(screen.getByRole("button", { name: "Recover it" }));
    expect(onRecover).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(onDiscard).toHaveBeenCalledTimes(1);
  });

  test("explains a refused recovery when the current text cannot be kept", () => {
    render(
      <ConflictRecovery
        at={new Date().toISOString()}
        failed
        onRecover={() => {}}
        onDiscard={() => {}}
      />,
    );

    expect(screen.getByRole("alert").textContent).toContain(
      "Couldn’t restore: a copy of the current text needs to be kept first.",
    );
  });
});
