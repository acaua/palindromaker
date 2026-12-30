import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vite-plus/test";

import BlueskyPostList from "@/components/bluesky-post-list";
import { postHash } from "@/lib/bluesky-post";
import { BSKY_DID, makeItem } from "@/test/bluesky-post";
import { cardLink } from "@/test/card-link";
import { renderAtExplore } from "@/test/render-with-router";

afterEach(cleanup);

describe("BlueskyPostList", () => {
  test("an account's own list does not name the author again", async () => {
    renderAtExplore(<BlueskyPostList items={[makeItem()]} linkAuthor={false} />);
    await screen.findAllByRole("listitem");

    expect(screen.queryByText("@a.bsky.social")).toBeNull();
  });

  test("shows each palindrome alone, with its author, age and link to the post", async () => {
    const first = makeItem({ text: "Look at this: Level! #palindrome" });
    const second = makeItem({
      uri: `at://${BSKY_DID}/app.bsky.feed.post/2`,
      text: "Noon",
      author: {
        did: BSKY_DID,
        handle: "b.bsky.social",
        displayName: "B",
        accountLabels: [],
        profileLabels: [],
      },
    });
    renderAtExplore(<BlueskyPostList items={[first, second]} />);
    await screen.findAllByRole("listitem");

    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    const link = cardLink(first.view.palindrome ?? "");
    expect(link?.getAttribute("href")).toBe(`/p#${postHash(first.post.uri)}`);
    expect(link?.querySelector(".letter-center-first")?.textContent).toBe("v");
    expect(screen.queryByText(/Look at this/)).toBeNull();
    expect(cardLink("Noon")?.getAttribute("href")).toBe(`/p#${postHash(second.post.uri)}`);
    expect(screen.getByRole("link", { name: "@a.bsky.social" }).getAttribute("href")).toBe(
      `/explore?account=${encodeURIComponent(BSKY_DID)}`,
    );
    expect(document.querySelectorAll("time")).toHaveLength(2);
  });

  test("shows likes, unless there are none", async () => {
    renderAtExplore(
      <BlueskyPostList
        items={[
          makeItem({ likeCount: 12, repostCount: 3, replyCount: 4 }),
          makeItem({ uri: `at://${BSKY_DID}/app.bsky.feed.post/2`, likeCount: 0 }),
        ]}
      />,
    );
    await screen.findAllByRole("listitem");

    expect(screen.getAllByText("Likes:")).toHaveLength(1);
    expect(screen.getByText("12")).not.toBeNull();
    expect(screen.queryByText("3")).toBeNull();
  });
});
