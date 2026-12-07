import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";

import { AppEnvironmentProvider } from "@/components/app-environment-context";
import { useVersionCapture } from "@/hooks/use-version-capture";
import { openAppEnvironment } from "@/lib/app-environment";
import type { EditorFacts } from "@/lib/editor-facts";
import { letterCountOf, readsBothWays } from "@/lib/letters";
import { versionsFor } from "@/lib/versions";
import { MAX_DOCUMENT_TEXT } from "@/lib/versions";
import { MemoryStorage } from "@/test/storages";

const facts = (raw: string): EditorFacts => ({
  hasLetters: letterCountOf(raw) > 0,
  isPalindrome: readsBothWays(raw),
  mirrorEnabled: false,
  raw,
  overLimit: raw.length > MAX_DOCUMENT_TEXT,
  shareable: false,
});

const Harness = ({
  value,
  docId,
  onCaptured,
}: {
  value: EditorFacts;
  docId: string;
  onCaptured: () => void;
}) => {
  const { captureNow, saveVersion } = useVersionCapture({ docId, facts: value, onCaptured });
  return (
    <>
      <button type="button" onClick={() => captureNow("share")}>
        share
      </button>
      <button type="button" onClick={saveVersion}>
        save
      </button>
    </>
  );
};

const setup = (initial: EditorFacts, docId = "doc-1") => {
  const storage = new MemoryStorage();
  const environment = openAppEnvironment({ storage, detectedLanguages: null });
  const versions = versionsFor(storage);
  const onCaptured = vi.fn();
  const tree = (value: EditorFacts) => (
    <AppEnvironmentProvider environment={environment}>
      <Harness value={value} docId={docId} onCaptured={onCaptured} />
    </AppEnvironmentProvider>
  );
  const view = render(tree(initial));
  return {
    ...view,
    onCaptured,
    update: (value: EditorFacts) => view.rerender(tree(value)),
    entries: () => versions.read(docId).state.entries,
  };
};

const idle = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useVersionCapture", () => {
  test("the mounted text is a baseline, never a version", () => {
    const view = setup(facts("spoon"));

    idle(10_000);

    expect(view.entries()).toEqual([]);
    expect(view.onCaptured).not.toHaveBeenCalled();
  });

  test("stable text becomes an automatic version", () => {
    const view = setup(facts(""));
    view.update(facts("guitar"));

    idle(4999);
    expect(view.entries()).toEqual([]);

    idle(1);
    expect(view.entries().map((entry) => entry.text)).toEqual(["guitar"]);
    expect(view.entries()[0]?.kind).toBe("auto");
    expect(view.onCaptured).toHaveBeenCalledWith("auto");
  });

  test("a share records the text immediately", () => {
    const view = setup(facts(""));
    view.update(facts("guitar"));

    fireEvent.click(screen.getByRole("button", { name: "share" }));

    expect(view.entries().map((entry) => entry.text)).toEqual(["guitar"]);
    expect(view.entries()[0]?.kind).toBe("share");
  });

  test("Save version records the current text", () => {
    const view = setup(facts(""));
    view.update(facts("piano"));

    fireEvent.click(screen.getByRole("button", { name: "save" }));

    expect(view.entries().map((entry) => entry.text)).toEqual(["piano"]);
    expect(view.entries()[0]?.kind).toBe("manual");
  });

  test("replacing the document keeps the text that was there", () => {
    const view = setup(facts("spoon"));
    view.update(facts("completely new text"));

    expect(view.entries().map((entry) => entry.text)).toEqual(["spoon"]);
  });

  test("leaving the editor flushes the current text", () => {
    const view = setup(facts(""));
    view.update(facts("still writing"));

    view.unmount();

    expect(view.entries().map((entry) => entry.text)).toEqual(["still writing"]);
  });

  test("texts past the storage cap are not versioned", () => {
    const view = setup(facts(""));
    view.update(facts("a".repeat(MAX_DOCUMENT_TEXT + 1)));

    idle(10_000);

    expect(view.entries()).toEqual([]);
  });

  test("the same text is recorded once", () => {
    const view = setup(facts(""));
    view.update(facts("guitar"));
    idle(5000);
    fireEvent.click(screen.getByRole("button", { name: "save" }));

    expect(view.entries()).toHaveLength(1);
  });
});
