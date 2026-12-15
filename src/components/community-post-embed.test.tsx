import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";

import CommunityPostEmbed from "@/components/community-post-embed";
import { useBlueskyPost } from "@/hooks/use-bluesky-post";
import type { BlueskyPostState } from "@/hooks/use-bluesky-post";
import { COMMUNITY_PACK } from "@/lib/community/challenges";
import { communityChallengeByNumber } from "@/lib/community/pack";
import type { CommunityChallenge } from "@/lib/community/types";
import { BSKY_URI, makePost } from "@/test/bluesky-post";

vi.mock("@/hooks/use-bluesky-post", () => ({ useBlueskyPost: vi.fn() }));
vi.mock("@/components/bluesky-embed", () => ({
  default: ({ uri, title }: { uri: string; title: string }) => (
    <div role="region" aria-label={title} data-uri={uri} />
  ),
}));

const mockedUseBlueskyPost = vi.mocked(useBlueskyPost);

const challenge293: CommunityChallenge = (() => {
  const found = communityChallengeByNumber(COMMUNITY_PACK, 293);
  if (!found) throw new Error("missing community challenge #293");
  return found;
})();

const postState = (overrides: Partial<BlueskyPostState> = {}): BlueskyPostState => ({
  status: "idle",
  post: null,
  failure: null,
  retry: vi.fn(),
  ...overrides,
});

beforeEach(() => {
  mockedUseBlueskyPost.mockReset();
  mockedUseBlueskyPost.mockReturnValue(postState());
});

afterEach(cleanup);

describe("CommunityPostEmbed", () => {
  test("stays closed with no fetch until the reader asks for the post", () => {
    render(<CommunityPostEmbed challenge={challenge293} />);

    const button = screen.getByRole("button", { name: "Show Bluesky post" });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.getAttribute("aria-describedby")).not.toBeNull();
    expect(screen.getByText("Loads the curator’s post from Bluesky.")).not.toBeNull();
    expect(screen.queryByRole("region", { name: "Bluesky post" })).toBeNull();
    expect(mockedUseBlueskyPost.mock.calls.every(([ref]) => ref === null)).toBe(true);

    fireEvent.click(button);

    expect(
      screen.getByRole("button", { name: "Hide Bluesky post" }).getAttribute("aria-expanded"),
    ).toBe("true");
    expect(mockedUseBlueskyPost.mock.calls.at(-1)?.[0]).toEqual({
      kind: "handle",
      handle: "liamg11t.bsky.social",
      rkey: "3n4b2pxrbu224",
    });
  });

  test("renders the official embed once the post is ready", () => {
    mockedUseBlueskyPost.mockReturnValue(postState({ status: "ready", post: makePost() }));
    render(<CommunityPostEmbed challenge={challenge293} />);

    fireEvent.click(screen.getByRole("button", { name: "Show Bluesky post" }));

    const embed = screen.getByRole("region", { name: "Bluesky post" });
    expect(embed.getAttribute("data-uri")).toBe(BSKY_URI);
  });

  test("shows loading while the post resolves", () => {
    mockedUseBlueskyPost.mockReturnValue(postState({ status: "loading" }));
    render(<CommunityPostEmbed challenge={challenge293} />);

    fireEvent.click(screen.getByRole("button", { name: "Show Bluesky post" }));

    expect(screen.getByRole("status").textContent).toBe("Loading the post…");
    expect(screen.queryByRole("region", { name: "Bluesky post" })).toBeNull();
  });

  test("shows a notice and no embed for a restricted post", () => {
    mockedUseBlueskyPost.mockReturnValue(
      postState({ status: "ready", post: makePost({ labels: ["porn"] }) }),
    );
    render(<CommunityPostEmbed challenge={challenge293} />);

    fireEvent.click(screen.getByRole("button", { name: "Show Bluesky post" }));

    expect(screen.getByRole("status").textContent).toBe(
      "This post isn’t available to logged-out viewers.",
    );
    expect(screen.queryByRole("region", { name: "Bluesky post" })).toBeNull();
  });

  test("shows the failure reason with a retry action", () => {
    const retry = vi.fn();
    mockedUseBlueskyPost.mockReturnValue(
      postState({ status: "failed", failure: { reason: "offline" }, retry }),
    );
    render(<CommunityPostEmbed challenge={challenge293} />);

    fireEvent.click(screen.getByRole("button", { name: "Show Bluesky post" }));

    expect(screen.getByRole("status").textContent).toBe(
      "You’re offline. Reconnect to load the post.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("region", { name: "Bluesky post" })).toBeNull();
  });

  test("does not offer an embed for a non-Bluesky announcement", () => {
    render(
      <CommunityPostEmbed
        challenge={{ ...challenge293, announcement: "https://example.com/post/1" }}
      />,
    );

    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("region", { name: "Bluesky post" })).toBeNull();
  });
});
