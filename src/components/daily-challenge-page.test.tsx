import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";

import { DailyChallengeView } from "@/components/daily-challenge-page";
import type { Challenge } from "@/lib/challenge";
import type { ChallengeProgress } from "@/lib/challenge-progress";

afterEach(cleanup);

const challenge: Challenge = {
  id: "en-contains-moon",
  kind: "contains",
  title: "Write a palindrome that contains the word “moon”.",
  word: "moon",
};

const progress = (overrides: Partial<ChallengeProgress> = {}): ChallengeProgress => ({
  current: 2,
  longest: 3,
  completedToday: false,
  completedChallengeId: null,
  days: [],
  ...overrides,
});

const renderView = (overrides: Partial<Parameters<typeof DailyChallengeView>[0]> = {}) => {
  const onStart = vi.fn();
  const onLanguageChange = vi.fn();
  render(
    <DailyChallengeView
      challenge={challenge}
      language="en"
      isToday
      missing={false}
      dateLabel="Tuesday, 8 December"
      progress={progress()}
      starting={false}
      failed={false}
      showLanguagePicker
      completedThisPrompt={false}
      streakComplete={false}
      onStart={onStart}
      onLanguageChange={onLanguageChange}
      {...overrides}
    />,
  );
  return { onStart, onLanguageChange };
};

describe("DailyChallengeView", () => {
  test("announces the date and prompt when the day turns over", () => {
    renderView();

    expect(screen.getByText("Tuesday, 8 December").getAttribute("aria-live")).toBe("polite");
    expect(screen.getByRole("heading", { name: challenge.title }).getAttribute("aria-live")).toBe(
      "polite",
    );
  });

  test("shows today's prompt, date and streak", () => {
    renderView();

    expect(screen.getByRole("heading", { name: "Daily challenge" })).not.toBeNull();
    expect(screen.getByText("Tuesday, 8 December")).not.toBeNull();
    expect(screen.getByText("Today’s challenge")).not.toBeNull();
    expect(screen.getByText(challenge.title)).not.toBeNull();
    expect(screen.getByText("Streak: 2")).not.toBeNull();
    expect(screen.getByText("Longest: 3")).not.toBeNull();
  });

  test("starting asks the page to create the document", () => {
    const { onStart } = renderView();

    fireEvent.click(screen.getByRole("button", { name: "Start writing" }));
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  test("offers to continue when a draft attempt exists", () => {
    const { onStart } = renderView({ canContinue: true });

    expect(screen.queryByRole("button", { name: "Start writing" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Continue writing" }));
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  test("the opening label wins while continuing", () => {
    renderView({ canContinue: true, starting: true });

    const button = screen.getByRole("button", { name: "Opening…" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
  });

  test("the completed prompt offers another go without hiding the streak", () => {
    renderView({
      progress: progress({ completedToday: true, completedChallengeId: challenge.id }),
      completedThisPrompt: true,
      canContinue: true,
    });

    expect(screen.getByRole("button", { name: "Write it again" })).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Continue writing" })).toBeNull();
    expect(screen.getByText("Completed today")).not.toBeNull();
    expect(screen.getByText(/Writing again won’t extend the streak/)).not.toBeNull();
  });

  test("another prompt after the streak is complete is practice", () => {
    renderView({
      progress: progress({ completedToday: true, completedChallengeId: "en-other" }),
      streakComplete: true,
    });

    expect(screen.getByText("Practice challenge")).not.toBeNull();
    expect(screen.getByText("Today’s streak counted")).not.toBeNull();
    expect(
      screen.getByText("Today already counts toward your streak. This prompt is practice."),
    ).not.toBeNull();
    expect(screen.getByRole("button", { name: "Start writing" })).not.toBeNull();
    expect(screen.queryByText("Completed today")).toBeNull();
    expect(screen.queryByRole("button", { name: "Write it again" })).toBeNull();
  });

  test("practice names its language and does not show the streak", () => {
    renderView({
      isToday: false,
      showLanguagePicker: false,
      backToToday: <a href="/daily">Back to today’s challenge</a>,
    });

    expect(screen.getByText("Practice challenge")).not.toBeNull();
    expect(screen.getByText("Challenge language: English")).not.toBeNull();
    expect(screen.getByText("Practice doesn’t count toward today’s streak.")).not.toBeNull();
    expect(screen.getByRole("link", { name: "Back to today’s challenge" })).not.toBeNull();
    expect(screen.queryByText(/Streak:/)).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  test("the language select changes the day's pool", () => {
    const { onLanguageChange } = renderView();

    fireEvent.change(screen.getByRole("combobox", { name: "Challenge language" }), {
      target: { value: "es" },
    });
    expect(onLanguageChange).toHaveBeenCalledWith("es");
  });

  test("a start failure and a stale link are announced", () => {
    renderView({ failed: true, missing: true });

    expect(screen.getAllByRole("alert")).toHaveLength(2);
  });

  test("the start button is disabled while the page is opening the document", () => {
    renderView({ starting: true });

    const button = screen.getByRole("button", { name: "Opening…" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
  });
});
