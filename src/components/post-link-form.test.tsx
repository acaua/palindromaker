import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";

import PostLinkForm from "@/components/post-link-form";
import { BSKY_URI as URI } from "@/test/bluesky-post";

afterEach(cleanup);

const submitLink = (value: string) => {
  const onSubmitUrl = vi.fn();
  render(<PostLinkForm onSubmitUrl={onSubmitUrl} />);
  fireEvent.change(screen.getByRole("textbox"), { target: { value } });
  fireEvent.submit(screen.getByRole("textbox").closest("form")!);
  return onSubmitUrl;
};

describe("PostLinkForm", () => {
  test("an at-uri is passed straight through", () => {
    const onSubmitUrl = submitLink(URI);
    expect(onSubmitUrl).toHaveBeenCalledWith(URI);
  });

  test("a handle link is passed on as a handle reference, not resolved", () => {
    const onSubmitUrl = submitLink("https://bsky.app/profile/bsky.app/post/3kq7aeuwbg42k");

    // the reader owns resolution; the form keeps the authority the user gave
    expect(onSubmitUrl).toHaveBeenCalledWith("at://bsky.app/app.bsky.feed.post/3kq7aeuwbg42k");
  });

  test("a handle at-uri keeps its handle authority", () => {
    const onSubmitUrl = submitLink("at://alice.bsky.social/app.bsky.feed.post/3abc");

    expect(onSubmitUrl).toHaveBeenCalledWith("at://alice.bsky.social/app.bsky.feed.post/3abc");
  });

  test("junk shows an error and submits nothing", () => {
    const onSubmitUrl = submitLink("hello world");
    expect(onSubmitUrl).not.toHaveBeenCalled();
    const input = screen.getByRole("textbox");
    const alert = screen.getByRole("alert");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("aria-describedby")).toBe(alert.getAttribute("id"));
    expect(alert.textContent).toContain("Bluesky post link");
  });

  test("typing clears the parse error", () => {
    submitLink("hello world");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "hello" } });

    expect(screen.queryByRole("alert")).toBeNull();
  });
});
