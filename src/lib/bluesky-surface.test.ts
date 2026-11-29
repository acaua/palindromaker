import { describe, expect, test } from "vite-plus/test";

import type { BlueskyPost } from "@/lib/bluesky-api";
import { surfaceListing, surfaceView } from "@/lib/bluesky-surface";
import { makePost } from "@/test/bluesky-post";

const tags = ["palíndromo", "palindromo"];

const withAuthor = (overrides: Partial<BlueskyPost["author"]>): BlueskyPost =>
  makePost({ author: { ...makePost().author, ...overrides } });

describe("surfaceListing", () => {
  test("hashtag explore lists only results that carry the searched tag", () => {
    const tagged = makePost({ tags: ["palindromo"] });
    const mentioned = makePost({ uri: `${makePost().uri}2`, tags: [] });

    const listing = surfaceListing([tagged, mentioned], "hashtagExplore", { tags });

    expect(listing.items.map(({ post }) => post)).toEqual([tagged]);
  });

  test("hashtag explore keeps the legacy post-label filter", () => {
    const adult = makePost({ labels: ["porn"] });
    const accountHidden = makePost({
      tags: ["palindromo"],
      author: { ...makePost().author, accountLabels: ["!hide"] },
    });

    const listing = surfaceListing([adult, accountHidden], "hashtagExplore", { tags });

    // the legacy filter reads post labels only: an account-level access label
    // does not hide the post here
    expect(listing.items.map(({ post }) => post)).toEqual([accountHidden]);
    expect(listing.allRestricted).toBe(false);
  });

  test("account explore lists only unrestricted posts that contain a palindrome", () => {
    const hit = makePost({ text: "Level" });
    const plain = makePost({ uri: `${makePost().uri}2`, text: "spoon" });
    const restricted = makePost({
      uri: `${makePost().uri}3`,
      text: "Level",
      labels: ["porn"],
    });

    const listing = surfaceListing([hit, plain, restricted], "accountExplore");

    expect(listing.items.map(({ post }) => post)).toEqual([hit]);
    expect(listing.allRestricted).toBe(false);
  });

  test("account explore applies record, access and profile labels, but not adult account labels", () => {
    const record = makePost({ recordLabels: ["!hide"] });
    const access = withAuthor({ accountLabels: ["!no-unauthenticated"] });
    const profile = withAuthor({ profileLabels: ["!no-unauthenticated"] });
    const adultAccount = withAuthor({ accountLabels: ["porn"] });

    const listing = surfaceListing([record, access, profile, adultAccount], "accountExplore");

    expect(listing.items.map(({ post }) => post)).toEqual([adultAccount]);
  });

  test("allRestricted is true only when every post considered is restricted", () => {
    const restricted = makePost({ labels: ["porn"] });
    const hit = makePost({ text: "Level" });

    expect(surfaceListing([restricted], "accountExplore").allRestricted).toBe(true);
    expect(surfaceListing([restricted, hit], "accountExplore").allRestricted).toBe(false);
    expect(surfaceListing([], "accountExplore").allRestricted).toBe(false);
  });
});

describe("surfaceView", () => {
  test("the reader keeps a restricted post but withholds its palindrome", () => {
    const item = surfaceView(makePost({ labels: ["porn"] }), "reader");

    expect(item.view.restricted).toBe(true);
    expect(item.view.palindrome).toBeNull();
    expect(item.post.labels).toEqual(["porn"]);
  });

  test("the reader still lists a restricted post, unlike the Explore surfaces", () => {
    const listing = surfaceListing([makePost({ labels: ["porn"] })], "reader");

    expect(listing.items).toHaveLength(1);
    expect(listing.items[0].view.palindrome).toBeNull();
  });

  test("the reader extracts the palindrome of an unrestricted post", () => {
    const item = surfaceView(makePost({ text: "Level" }), "reader");

    expect(item.view.restricted).toBe(false);
    expect(item.view.palindrome).toBe("Level");
  });
});
