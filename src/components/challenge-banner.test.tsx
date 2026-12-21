import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vite-plus/test";

import ChallengeBanner from "@/components/challenge-banner";
import type { Challenge, ChallengeStatus } from "@/lib/challenge";

afterEach(cleanup);

const contains: Challenge = {
  id: "test-contains",
  kind: "contains",
  title: "Write a palindrome that contains the word “moon”.",
  word: "moon",
};

const center: Challenge = {
  id: "test-center",
  kind: "center",
  title: "Write a palindrome with a single “a” in the exact center.",
  center: "a",
};

const length: Challenge = {
  id: "test-length",
  kind: "length",
  title: "Write a palindrome between 15 and 30 letters long.",
  min: 15,
  max: 30,
};

const renderBanner = (challenge: Challenge, status: ChallengeStatus, counts = true, streak = 0) =>
  render(<ChallengeBanner challenge={challenge} status={status} counts={counts} streak={streak} />);

describe("ChallengeBanner", () => {
  test("shows the prompt and the day's label", () => {
    renderBanner(contains, "notPalindrome");
    expect(screen.getByText("Today’s challenge")).not.toBeNull();
    expect(screen.getByText(contains.title)).not.toBeNull();
    expect(screen.getByRole("status").textContent).toBe("Not a palindrome yet.");
    expect(screen.queryByText(/Streak:/)).toBeNull();
  });

  test("a met challenge names the streak", () => {
    renderBanner(contains, "met", true, 4);
    expect(screen.getByText("Streak: 4")).not.toBeNull();
    expect(screen.getByRole("status").textContent).toBe("Challenge complete — streak 4");
  });

  test("a met challenge with no streak yet is still complete", () => {
    renderBanner(contains, "met", true, 0);
    expect(screen.getByRole("status").textContent).toBe("Challenge complete");
  });

  test("practice reads as practice and never claims a streak", () => {
    renderBanner(contains, "met", false, 7);
    expect(screen.getByText("Practice challenge")).not.toBeNull();
    expect(screen.getByText("Practice doesn’t count toward today’s streak.")).not.toBeNull();
    expect(screen.queryByText(/Streak:/)).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("Practice complete — nice work.");
  });

  test("offers the share control only once the prompt is met", () => {
    const share = <button type="button">share it</button>;
    const props = { challenge: contains, counts: true, streak: 1, share };
    const { rerender } = render(<ChallengeBanner {...props} status="notPalindrome" />);
    expect(screen.queryByRole("button", { name: "share it" })).toBeNull();

    rerender(<ChallengeBanner {...props} status="met" />);
    expect(screen.getByRole("button", { name: "share it" })).not.toBeNull();
    // the live region announces the result, not the control
    expect(screen.getByRole("status").textContent).toBe("Challenge complete — streak 1");
  });

  test("the status names the exact rule still missing", () => {
    renderBanner(contains, "missingWord");
    expect(screen.getByRole("status").textContent).toBe("Include “moon”.");

    cleanup();
    renderBanner(center, "wrongCenter");
    expect(screen.getByRole("status").textContent).toBe("The center needs to be “a”.");

    cleanup();
    renderBanner(length, "tooShort");
    expect(screen.getByRole("status").textContent).toBe("At least 15 letters.");

    cleanup();
    renderBanner(length, "tooLong");
    expect(screen.getByRole("status").textContent).toBe("At most 30 letters.");
  });
});
