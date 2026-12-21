import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";

import StatusBar from "@/components/status-bar";
import type { EditorFacts } from "@/lib/editor-facts";
import { stubClipboard } from "@/test/stub-clipboard";

afterEach(cleanup);
afterEach(() => vi.restoreAllMocks());

const raw = "A b, b a";
// passed to the component instead of reading the environment's location, so
// the share URLs the test asserts on are deterministic
const origin = "https://example.test";

const facts = (overrides: Partial<EditorFacts> = {}): EditorFacts => ({
  hasLetters: true,
  isPalindrome: true,
  lettersLeft: 0,
  mirrorEnabled: false,
  raw,
  overLimit: false,
  shareable: true,
  ...overrides,
});

// StatusBar is presentational: the editor state arrives as facts, so the
// test needs no ProseMirror harness
const Harness = ({
  value,
  onToggleFavorite = () => {},
  favorite = false,
  saveStatus = "idle",
  favoriteDisabled = false,
  historyOpen = false,
  onToggleHistory = () => {},
  onShared = () => {},
  canUndo = false,
  canRedo = false,
  onUndo = () => {},
  onRedo = () => {},
}: {
  value: EditorFacts;
  onToggleFavorite?: () => void;
  favorite?: boolean;
  saveStatus?: "idle" | "saved" | "savedNoVersion" | "favorited" | "unfavorited" | "unavailable";
  favoriteDisabled?: boolean;
  historyOpen?: boolean;
  onToggleHistory?: () => void;
  onShared?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
}) => {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  return (
    <StatusBar
      facts={value}
      origin={origin}
      finderOpen={false}
      onToggleFinder={() => {}}
      triggerRef={triggerRef}
      onToggleFavorite={onToggleFavorite}
      favorite={favorite}
      saveStatus={saveStatus}
      favoriteDisabled={favoriteDisabled}
      historyOpen={historyOpen}
      onToggleHistory={onToggleHistory}
      onShared={onShared}
      canUndo={canUndo}
      canRedo={canRedo}
      onUndo={onUndo}
      onRedo={onRedo}
    />
  );
};

const openMore = () => fireEvent.click(screen.getByRole("button", { name: "More" }));

const shareTrigger = () => screen.getByRole("button", { name: "Share" });

const openMenu = async () => {
  const trigger = await screen.findByRole("button", { name: "Share" });
  await act(async () => {
    fireEvent.click(trigger);
  });
  return trigger;
};

describe("StatusBar menu", () => {
  test("the menu adds the document to the favorites", () => {
    const onToggleFavorite = vi.fn();
    render(<Harness value={facts()} onToggleFavorite={onToggleFavorite} />);

    openMore();
    fireEvent.click(screen.getByRole("button", { name: "Add to favorites" }));

    expect(onToggleFavorite).toHaveBeenCalledTimes(1);
  });

  test("the favorite is disabled when there is no text", () => {
    render(<Harness value={facts({ hasLetters: false })} favoriteDisabled />);

    openMore();
    expect(screen.getByRole("button", { name: "Add to favorites" }).getAttribute("disabled")).toBe(
      "",
    );
  });

  test("a save says so in place of the status", () => {
    const { container } = render(<Harness value={facts()} saveStatus="saved" />);

    expect(container.querySelector('span[role="status"]')?.textContent).toContain(
      "Saved. This version is in your history.",
    );
  });

  test("a favorite offers its removal and is confirmed", () => {
    const { container } = render(<Harness value={facts()} favorite saveStatus="favorited" />);

    openMore();
    expect(screen.getByRole("button", { name: "Remove from favorites" })).not.toBeNull();
    expect(container.querySelector('span[role="status"]')?.textContent).toContain(
      "Added to favorites",
    );
  });

  test("undo and redo follow their availability and call back", () => {
    const onUndo = vi.fn();
    const onRedo = vi.fn();
    render(<Harness value={facts()} canUndo onUndo={onUndo} onRedo={onRedo} />);

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(onUndo).toHaveBeenCalledTimes(1);
    openMore();
    expect(screen.getByRole("button", { name: "Redo" }).getAttribute("disabled")).toBe("");
  });

  test("a save without a kept version still says the document was saved", () => {
    const { container } = render(<Harness value={facts()} saveStatus="savedNoVersion" />);

    expect(container.querySelector('span[role="status"]')?.textContent).toContain(
      "Saved, but this version couldn’t be added to your history.",
    );
  });

  test("an unavailable save explains itself", () => {
    render(<Harness value={facts()} saveStatus="unavailable" />);

    const messages = screen.getAllByRole("status").map((node) => node.textContent ?? "");
    expect(messages.some((text) => text.includes("This browser couldn’t save that"))).toBe(true);
  });

  test("the History button toggles the timeline", () => {
    const onToggleHistory = vi.fn();
    render(<Harness value={facts()} onToggleHistory={onToggleHistory} />);

    openMore();
    fireEvent.click(screen.getByRole("button", { name: "History" }));

    expect(onToggleHistory).toHaveBeenCalledTimes(1);
    // the menu closes and the focus returns to it, where the drawer will too
    const more = screen.getByRole("button", { name: "More" });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(more);
  });
});

describe("StatusBar share menu", () => {
  test("a share action captures the text first", async () => {
    stubClipboard(async () => {});
    const onShared = vi.fn();
    render(<Harness value={facts()} onShared={onShared} />);
    await openMenu();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy text" }));
    });

    expect(onShared).toHaveBeenCalledTimes(1);
  });

  test("copies the text from the menu and flashes the trigger", async () => {
    const written: string[] = [];
    stubClipboard(async (text) => {
      written.push(text);
    });
    const { container } = render(<Harness value={facts()} />);
    const trigger = await openMenu();

    expect(trigger.getAttribute("title")).toContain("Share this palindrome");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy text" }));
    });

    expect(written).toEqual([raw]);
    // the menu closed, the trigger took focus back, and it flashed
    expect(screen.queryByRole("button", { name: "Copy text" })).toBeNull();
    expect(document.activeElement).toBe(trigger);
    expect(trigger.textContent).toContain("Copied!");
    expect(container.querySelector('span[role="status"].sr-only')?.textContent).toContain(
      "Copied!",
    );
  });

  test("says so when the copy is refused", async () => {
    stubClipboard(async () => {
      throw new Error("denied");
    });
    const { container } = render(<Harness value={facts()} />);
    const trigger = await openMenu();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy text" }));
    });

    expect(trigger.textContent).toContain("Couldn’t copy");
    expect(container.querySelector('span[role="status"].sr-only')?.textContent).toContain(
      "Couldn’t copy",
    );
  });

  test("copies the /p link from the menu", async () => {
    const written: string[] = [];
    stubClipboard(async (text) => {
      written.push(text);
    });
    render(<Harness value={facts()} />);
    await openMenu();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    });

    expect(written).toEqual([`${origin}/p#t=${encodeURIComponent(raw)}`]);
  });

  test("opens the Bluesky composer from the menu", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    render(<Harness value={facts()} />);
    await openMenu();

    fireEvent.click(screen.getByRole("button", { name: "Post to Bluesky" }));

    const text = `${raw}\n\n${origin}/p#t=${encodeURIComponent(raw)}`;
    expect(open).toHaveBeenCalledWith(
      `https://bsky.app/intent/compose?text=${encodeURIComponent(text)}`,
      "_blank",
      "noopener,noreferrer",
    );
  });

  test("disables Post to Bluesky past 300 graphemes", async () => {
    render(<Harness value={facts({ raw: "a".repeat(301) })} />);
    await openMenu();

    const post = screen.getByRole("button", { name: "Post to Bluesky" });
    expect(post.getAttribute("disabled")).toBe("");
    expect(post.getAttribute("title")).toContain("Too long");
    expect(screen.getByText("Too long for a Bluesky post (300 characters max)")).not.toBeNull();
  });

  test("Esc closes the menu and refocuses the trigger", async () => {
    render(<Harness value={facts()} />);
    const trigger = await openMenu();

    await act(async () => {
      fireEvent.keyDown(document, { key: "Escape" });
    });

    expect(screen.queryByRole("button", { name: "Copy link" })).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  test("a click outside closes the menu without stealing focus", async () => {
    render(<Harness value={facts()} />);
    const trigger = await openMenu();

    await act(async () => {
      fireEvent.pointerDown(document.body);
    });

    expect(screen.queryByRole("button", { name: "Copy link" })).toBeNull();
    // focus stays where the click landed, not on the trigger
    expect(document.activeElement).not.toBe(trigger);
  });

  test("is disabled with a reason when the text is not a palindrome", async () => {
    render(<Harness value={facts({ isPalindrome: false, shareable: false })} />);
    await screen.findByRole("status");

    expect(shareTrigger().getAttribute("disabled")).toBe("");
    expect(shareTrigger().getAttribute("title")).toContain("isn’t a palindrome yet");
    const reasonId = shareTrigger().getAttribute("aria-describedby");
    expect(reasonId).not.toBeNull();
    expect(document.getElementById(reasonId!)?.textContent).toBe("The text isn’t a palindrome yet");
    expect(screen.getByText("The text isn’t a palindrome yet")).not.toBeNull();
  });

  test("is disabled with the length reason when the text is over the cap", async () => {
    render(<Harness value={facts({ overLimit: true, shareable: false })} />);
    await screen.findByRole("status");

    expect(shareTrigger().getAttribute("disabled")).toBe("");
    expect(shareTrigger().getAttribute("title")).toContain("too long to share");
    const reasonId = shareTrigger().getAttribute("aria-describedby");
    expect(document.getElementById(reasonId!)?.textContent).toContain("too long to share");
  });

  test("is disabled for the empty document despite its vacuous palindrome", async () => {
    render(<Harness value={facts({ hasLetters: false, shareable: false, raw: "" })} />);
    await screen.findByRole("status");

    expect(shareTrigger().getAttribute("disabled")).toBe("");
    expect(shareTrigger().getAttribute("title")).toBe("Write something to share");
    const reasonId = shareTrigger().getAttribute("aria-describedby");
    expect(document.getElementById(reasonId!)?.textContent).toBe("Write something to share");
  });

  test("the disabled reason stays out of the visible toolbar", async () => {
    render(<Harness value={facts({ isPalindrome: false, shareable: false })} />);
    await screen.findByRole("status");

    const reasonId = shareTrigger().getAttribute("aria-describedby");
    expect(document.getElementById(reasonId!)?.className).toContain("sr-only");
  });
});
