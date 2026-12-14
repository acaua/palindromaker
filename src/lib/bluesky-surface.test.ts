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

  test("hashtag explore applies the reader's full logged-out policy", () => {
    const adult = makePost({ tags: ["palindromo"], labels: ["porn"] });
    const hidden = makePost({
      uri: `${makePost().uri}2`,
      tags: ["palindromo"],
      labels: ["!hide"],
    });
    const selfLabeled = makePost({
      uri: `${makePost().uri}3`,
      tags: ["palindromo"],
      recordLabels: ["!hide"],
    });
    const malformed = makePost({
      uri: `${makePost().uri}4`,
      tags: ["palindromo"],
      recordLabels: ["!malformed-label"],
    });
    const accountHidden = makePost({
      uri: `${makePost().uri}5`,
      tags: ["palindromo"],
      author: { ...makePost().author, accountLabels: ["!hide"] },
    });
    const profileHidden = makePost({
      uri: `${makePost().uri}6`,
      tags: ["palindromo"],
      author: { ...makePost().author, profileLabels: ["!no-unauthenticated"] },
    });

    const listing = surfaceListing(
      [adult, hidden, selfLabeled, malformed, accountHidden, profileHidden],
      "hashtagExplore",
      { tags },
    );

    // every restriction the reader applies also withholds the post here
    expect(listing.items).toEqual([]);
    expect(listing.restricted).toBe(6);
    expect(listing.allRestricted).toBe(true);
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

  test("reports how many posts it withheld, so a listing cannot look complete", () => {
    const restricted = makePost({ labels: ["porn"] });
    const record = makePost({ uri: `${makePost().uri}2`, recordLabels: ["!hide"] });
    const hit = makePost({ uri: `${makePost().uri}3`, text: "Level" });

    const listing = surfaceListing([restricted, record, hit], "accountExplore");

    expect(listing.restricted).toBe(2);
    expect(surfaceListing([hit], "accountExplore").restricted).toBe(0);
  });

  test("the thread lists unrestricted replies that contain a palindrome", () => {
    const hit = makePost({ text: "Level" });
    const plain = makePost({ uri: `${makePost().uri}2`, text: "spoon" });
    const restricted = makePost({ uri: `${makePost().uri}3`, text: "Level", labels: ["porn"] });
    const accountHidden = makePost({
      uri: `${makePost().uri}4`,
      text: "Level",
      author: { ...makePost().author, accountLabels: ["!no-unauthenticated"] },
    });

    const listing = surfaceListing([hit, plain, restricted, accountHidden], "thread");

    expect(listing.items.map(({ post }) => post)).toEqual([hit]);
    // the rule is the reader's logged-out one, so the same reply is withheld
    // here as when it is opened on its own
    expect(listing.restricted).toBe(2);
  });
});

describe("surfaceView", () => {
  test("the reader keeps a restricted post but withholds its palindrome", () => {
    const item = surfaceView(makePost({ labels: ["porn"] }), "reader");

    expect(item.view.restricted).toBe(true);
    expect(item.view.palindrome).toBeNull();
    expect(item.post.labels).toEqual(["porn"]);
  });

  test("the reader extracts the palindrome of an unrestricted post", () => {
    const item = surfaceView(makePost({ text: "Level" }), "reader");

    expect(item.view.restricted).toBe(false);
    expect(item.view.palindrome).toBe("Level");
  });
});
