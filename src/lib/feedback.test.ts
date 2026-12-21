import { describe, expect, test } from "vite-plus/test";

import { FEEDBACK_EMAIL, feedbackHref } from "@/lib/feedback";

describe("feedbackHref", () => {
  test("addresses the alias and encodes the subject", () => {
    expect(feedbackHref("Palindromaker feedback")).toBe(
      `mailto:${FEEDBACK_EMAIL}?subject=Palindromaker%20feedback`,
    );
    expect(feedbackHref("Retour & idées")).toBe(
      `mailto:${FEEDBACK_EMAIL}?subject=Retour%20%26%20id%C3%A9es`,
    );
  });
});
