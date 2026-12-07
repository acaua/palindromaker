import { describe, expect, test } from "vite-plus/test";

import type { BlueskyPost } from "@/lib/bluesky-api";
import { THREAD_LIST_LIMIT, palindromeExcerpt, threadPalindromes } from "@/lib/bluesky-thread";
import { makePost } from "@/test/bluesky-post";

const reply = (rkey: string, overrides: Partial<BlueskyPost> = {}): BlueskyPost =>
  makePost({
    uri: `at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.post/${rkey}`,
    ...overrides,
  });

describe("threadPalindromes", () => {
  test("keeps only replies that contain a palindrome", () => {
    const hit = reply("hit", { text: "Level" });
    const plain = reply("plain", { text: "spoon" });

    const result = threadPalindromes([hit, plain]);

    expect(result.items.map(({ post }) => post)).toEqual([hit]);
    expect(result.replies).toBe(2);
    expect(result.total).toBe(1);
    expect(result.hidden).toBe(0);
    expect(result.truncated).toBe(false);
  });

  test("orders longest first, then the most engaged", () => {
    const long = reply("long", { text: "A man, a plan, a canal: Panama" });
    const five = reply("five", { text: "Level" });
    const fourQuiet = reply("four-quiet", { text: "Deed" });
    const fourLoud = reply("four-loud", { text: "Noon", likeCount: 9 });

    const result = threadPalindromes([fourQuiet, long, five, fourLoud]);

    expect(result.items.map(({ post }) => post)).toEqual([long, five, fourLoud, fourQuiet]);
  });

  test("same length and engagement falls back to URI, so the order is deterministic", () => {
    const second = reply("b", { text: "Noon" });
    const first = reply("a", { text: "Deed" });

    const result = threadPalindromes([second, first]);

    expect(result.items.map(({ post }) => post.uri)).toEqual([first.uri, second.uri]);
  });

  test("collapses duplicates by letter space and keeps the best-engaged copy", () => {
    const quiet = reply("quiet", { text: "A man, a plan, a canal: Panama", likeCount: 1 });
    const loud = reply("loud", { text: "A man a plan a canal Panama", likeCount: 50 });
    const third = reply("third", { text: "A man, a plan, a canal: Panama!" });

    const result = threadPalindromes([quiet, loud, third]);

    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.post.uri).toBe(loud.uri);
    expect(result.items[0]?.alsoPosted).toBe(2);
  });

  test("a restricted reply is counted but never shown, even when it duplicates a shown one", () => {
    const restricted = reply("restricted", { text: "Level", labels: ["porn"] });
    const shown = reply("shown", { text: "Level" });

    const result = threadPalindromes([restricted, shown]);

    expect(result.items.map(({ post }) => post)).toEqual([shown]);
    expect(result.items[0]?.alsoPosted).toBe(0);
    expect(result.hidden).toBe(1);
  });

  test("caps the shown rows but reports the true total", () => {
    const texts = ["Wow", "Noon", "Level", "Kayak", "Radar", "Civic", "Refer"];
    const posts = texts.map((text, index) => reply(`r${index}`, { text }));

    const result = threadPalindromes(posts);

    expect(result.items).toHaveLength(THREAD_LIST_LIMIT);
    expect(result.total).toBe(texts.length);
  });

  test("caps the rows at the requested limit while reporting the true total", () => {
    const texts = ["Wow", "Noon", "Level", "Kayak", "Radar", "Civic"];
    const posts = texts.map((text, index) => reply(`r${index}`, { text }));

    const result = threadPalindromes(posts, { limit: 2 });

    expect(result.items).toHaveLength(2);
    expect(result.total).toBe(texts.length);
  });

  test("an unbounded limit returns every distinct palindrome", () => {
    const texts = ["Wow", "Noon", "Level", "Kayak", "Radar", "Civic"];
    const posts = texts.map((text, index) => reply(`r${index}`, { text }));

    const result = threadPalindromes(posts, { limit: Number.POSITIVE_INFINITY });

    expect(result.items).toHaveLength(texts.length);
    expect(result.total).toBe(texts.length);
  });

  test("carries the transport's truncation through", () => {
    const result = threadPalindromes([reply("hit", { text: "Level" })], { truncated: true });

    expect(result.truncated).toBe(true);
  });

  test("an empty thread is empty, not a failure", () => {
    const result = threadPalindromes([]);

    expect(result.items).toEqual([]);
    expect(result.total).toBe(0);
    expect(result.replies).toBe(0);
  });
});

describe("palindromeExcerpt", () => {
  test("leaves a short palindrome alone and collapses whitespace", () => {
    expect(palindromeExcerpt("A man, a plan")).toBe("A man, a plan");
    expect(palindromeExcerpt("  A   man,\n a plan  ")).toBe("A man, a plan");
  });

  test("keeps exactly the limit unchanged", () => {
    const exact = "a".repeat(40);

    expect(palindromeExcerpt(exact)).toBe(exact);
    expect(palindromeExcerpt(exact).endsWith("…")).toBe(false);
  });

  test("cuts longer text at the limit with an ellipsis", () => {
    const excerpt = palindromeExcerpt("a".repeat(50));

    expect(Array.from(excerpt)).toHaveLength(40);
    expect(excerpt.endsWith("…")).toBe(true);
  });

  test("counts code points, so an astral letter is never split", () => {
    const excerpt = palindromeExcerpt("😀".repeat(50));

    expect(Array.from(excerpt)).toHaveLength(40);
    expect(excerpt.startsWith("😀".repeat(39))).toBe(true);
  });

  test("takes a custom limit", () => {
    expect(palindromeExcerpt("Level", 3)).toBe("Le…");
  });
});
