import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vite-plus/test";

import WorkAtRisk from "@/components/work-at-risk";

afterEach(cleanup);

describe("WorkAtRisk", () => {
  test("blocked storage says nothing is being saved and offers a copy", () => {
    render(<WorkAtRisk raw="level" kind="blocked" />);

    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("blocks site storage");
    expect(screen.getByRole("button", { name: "Copy my text" })).not.toBeNull();
  });

  test("a failed write uses the failure message", () => {
    render(<WorkAtRisk raw="level" kind="failed" />);

    expect(screen.getByRole("alert").textContent).toContain("Couldn’t save in this browser");
  });

  test("a failed version says the document itself is saved", () => {
    render(<WorkAtRisk raw="level" kind="version" />);

    expect(screen.getByRole("alert").textContent).toContain("The document is saved");
  });
});
