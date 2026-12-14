import { describe, expect, test } from "vite-plus/test";

import { liveDocumentId, setLiveDocumentId, subscribeLiveDocument } from "@/lib/live-document";

describe("live document store", () => {
  test("notifies subscribers only when the id changes", () => {
    const seen: Array<string | null> = [];
    const unsubscribe = subscribeLiveDocument(() => seen.push(liveDocumentId()));

    setLiveDocumentId("one");
    setLiveDocumentId("one");
    setLiveDocumentId("two");
    setLiveDocumentId(null);
    unsubscribe();
    setLiveDocumentId("three");

    expect(seen).toEqual(["one", "two", null]);
    setLiveDocumentId(null);
  });
});
