import { describe, expect, test } from "vite-plus/test";

import { routePath } from "./route-path";

describe("routePath", () => {
  test("normalizes a document id out of the telemetry path", () => {
    expect(routePath("/d/8f14e45f-ceea-467a-9b3a-2d7f6a1e9c11")).toBe("/d/:id");
    expect(routePath("/d/")).toBe("/d/:id");
  });

  test("keeps the stable routes unchanged", () => {
    for (const path of ["/", "/daily", "/explore", "/saved", "/about", "/p"]) {
      expect(routePath(path)).toBe(path);
    }
  });

  test("treats an empty pathname as the root", () => {
    expect(routePath("")).toBe("/");
  });
});
