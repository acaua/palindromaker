import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";

import { AppEnvironmentProvider } from "@/components/app-environment-context";
import { useVersionCapture } from "@/hooks/use-version-capture";
import type { CaptureOutcome } from "@/hooks/use-version-capture";
import { openAppEnvironment } from "@/lib/app-environment";
import { localBackend } from "@/lib/content-backend";
import type { EditorFacts } from "@/lib/editor-facts";
import { letterCountOf, readsBothWays } from "@/lib/letters";
import { versionsFor } from "@/lib/versions";
import { MAX_VERSION_TEXT } from "@/lib/versions";
import { MemoryStorage } from "@/test/storages";

const facts = (raw: string): EditorFacts => ({
  hasLetters: letterCountOf(raw) > 0,
  isPalindrome: readsBothWays(raw),
  mirrorEnabled: false,
  raw,
  overLimit: raw.length > MAX_VERSION_TEXT,
  shareable: false,
});

const Harness = ({
  value,
  docId,
  baseline,
  onCaptured,
  onOutcome,
}: {
  value: EditorFacts;
  docId: string;
  baseline: boolean;
  onCaptured: () => void;
  onOutcome: (outcome: CaptureOutcome) => void;
}) => {
  const { captureNow, saveVersion, pinCurrent } = useVersionCapture({
    docId,
    facts: value,
    baseline,
    onCaptured,
  });
  return (
    <>
      <button type="button" onClick={() => void captureNow("share").then(onOutcome)}>
        share
      </button>
      <button type="button" onClick={() => void saveVersion().then(onOutcome)}>
        save
      </button>
      <button type="button" onClick={() => void pinCurrent().then(onOutcome)}>
        pin
      </button>
    </>
  );
};

const setup = (initial: EditorFacts, docId = "doc-1", { baseline = false } = {}) => {
  const storage = new MemoryStorage();
  const environment = openAppEnvironment({ storage, detectedLanguages: null });
  const versions = versionsFor(localBackend(storage));
  const onCaptured = vi.fn();
  const onOutcome = vi.fn<(outcome: CaptureOutcome) => void>();
  const tree = (value: EditorFacts) => (
    <AppEnvironmentProvider environment={environment}>
      <Harness
        value={value}
        docId={docId}
        baseline={baseline}
        onCaptured={onCaptured}
        onOutcome={onOutcome}
      />
    </AppEnvironmentProvider>
  );
  const view = render(tree(initial));
  return {
    ...view,
    onCaptured,
    onOutcome,
    update: (value: EditorFacts) => view.rerender(tree(value)),
    entries: async () => (await versions.read(docId)).state.entries,
  };
};

const settle = async () => {
  for (let index = 0; index < 4; index += 1) await Promise.resolve();
};

const idle = async (ms: number) => {
  await act(async () => {
    vi.advanceTimersByTime(ms);
    await settle();
  });
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useVersionCapture", () => {
  test("the mounted text is a baseline, never a version", async () => {
    const view = setup(facts("spoon"));

    await idle(10_000);

    expect(await view.entries()).toEqual([]);
    expect(view.onCaptured).not.toHaveBeenCalled();
  });

  test("a library document records its opened text", async () => {
    const view = setup(facts("A man, a plan, a canal: Panama"), "doc-1", { baseline: true });
    await settle();

    expect((await view.entries()).map((entry) => entry.text)).toEqual([
      "A man, a plan, a canal: Panama",
    ]);
    expect((await view.entries())[0]?.kind).toBe("manual");
    expect(view.onOutcome).not.toHaveBeenCalled();
  });

  test("stable text becomes an automatic version", async () => {
    const view = setup(facts(""));
    view.update(facts("guitar"));

    await idle(4999);
    expect(await view.entries()).toEqual([]);

    await idle(1);
    expect((await view.entries()).map((entry) => entry.text)).toEqual(["guitar"]);
    expect((await view.entries())[0]?.kind).toBe("auto");
    expect(view.onCaptured).toHaveBeenCalledWith("auto");
  });

  test("a share records the text immediately", async () => {
    const view = setup(facts(""));
    view.update(facts("guitar"));

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "share" }));
      await settle();
    });

    expect((await view.entries()).map((entry) => entry.text)).toEqual(["guitar"]);
    expect((await view.entries())[0]?.kind).toBe("share");
  });

  test("Save version records the current text and reports a duplicate as present", async () => {
    const view = setup(facts(""));
    view.update(facts("piano"));

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "save" }));
      await settle();
    });
    expect((await view.entries()).map((entry) => entry.text)).toEqual(["piano"]);
    expect((await view.entries())[0]?.kind).toBe("manual");
    expect(view.onOutcome).toHaveBeenLastCalledWith("saved");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "save" }));
      await settle();
    });
    expect(view.onOutcome).toHaveBeenLastCalledWith("present");
  });

  test("a pin keeps the current reading, even a two-letter one", async () => {
    const view = setup(facts(""));
    view.update(facts("aa"));

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "pin" }));
      await settle();
    });

    expect(await view.entries()).toMatchObject([
      { text: "aa", kind: "manual", pinned: true, palindromic: true },
    ]);
    expect(view.onOutcome).toHaveBeenLastCalledWith("saved");
  });

  test("replacing the document keeps the text that was there", async () => {
    const view = setup(facts("spoon"));
    view.update(facts("completely new text"));
    await settle();

    expect((await view.entries()).map((entry) => entry.text)).toEqual(["spoon"]);
  });

  test("leaving the editor flushes the current text", async () => {
    const view = setup(facts(""));
    view.update(facts("still writing"));

    await act(async () => {
      view.unmount();
      await settle();
    });

    expect((await view.entries()).map((entry) => entry.text)).toEqual(["still writing"]);
  });

  test("texts past the storage cap are not versioned", async () => {
    const view = setup(facts(""));
    view.update(facts("a".repeat(MAX_VERSION_TEXT + 1)));

    await idle(10_000);

    expect(await view.entries()).toEqual([]);
  });

  test("the same text is recorded once", async () => {
    const view = setup(facts(""));
    view.update(facts("guitar"));
    await idle(5000);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "save" }));
      await settle();
    });

    expect(await view.entries()).toHaveLength(1);
  });
});
