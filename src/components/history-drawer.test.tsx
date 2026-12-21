import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";

import { AppEnvironmentProvider } from "@/components/app-environment-context";
import HistoryDrawer from "@/components/history-drawer";
import { openAppEnvironment } from "@/lib/app-environment";
import type { AppEnvironment } from "@/lib/app-environment";
import type { ReplaceOutcome } from "@/lib/document-session";
import { versionsKey } from "@/lib/versions";
import { MemoryStorage } from "@/test/storages";

const AT = "2026-12-07T10:00:00.000Z";

const renderDrawer = (
  storage: MemoryStorage,
  {
    open = true,
    docId = "doc",
    environment: injectedEnvironment,
    onRestore = async () => "replaced" as ReplaceOutcome,
  }: {
    open?: boolean;
    docId?: string;
    environment?: AppEnvironment;
    onRestore?: (text: string) => Promise<ReplaceOutcome> | ReplaceOutcome;
  } = {},
) => {
  const environment =
    injectedEnvironment ?? openAppEnvironment({ storage, detectedLanguages: null });
  const rendered = render(
    <AppEnvironmentProvider environment={environment}>
      <HistoryDrawer
        docId={docId}
        open={open}
        onClose={() => {}}
        currentText="spoon"
        onRestore={onRestore}
      />
    </AppEnvironmentProvider>,
  );
  return { ...rendered, environment };
};

const seed = (storage: MemoryStorage, entries: object[]) =>
  storage.setItem(versionsKey("doc"), JSON.stringify({ version: 1, entries }));

afterEach(cleanup);

describe("HistoryDrawer", () => {
  test("closed renders nothing", () => {
    const { container } = renderDrawer(new MemoryStorage(), { open: false });
    expect(container.firstChild).toBeNull();
  });

  test("lists the timeline newest first and restores a version", async () => {
    const storage = new MemoryStorage();
    seed(storage, [
      { id: "a", text: "guitar", at: AT, kind: "auto" },
      { id: "b", text: "guitar solo", at: "2026-12-07T11:00:00.000Z", kind: "manual" },
    ]);
    const onRestore = vi.fn();
    renderDrawer(storage, { onRestore });

    expect(await screen.findByRole("region", { name: "Version history" })).not.toBeNull();
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Restore" })).toHaveLength(2));
    // the newest saved version is compared with the current text
    expect(screen.getByText(/\+ spoon/)).not.toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: "Restore" })[0]!);

    await waitFor(() => expect(onRestore).toHaveBeenCalledWith("guitar solo"));
  });

  test("a refused restore keeps the current text and explains why", async () => {
    const storage = new MemoryStorage();
    seed(storage, [{ id: "a", text: "guitar", at: AT, kind: "auto" }]);
    const onRestore = vi.fn(async () => "failed" as ReplaceOutcome);
    renderDrawer(storage, { onRestore });

    fireEvent.click(await screen.findByRole("button", { name: "Restore" }));

    expect(await screen.findByText(/Couldn’t restore: a copy of the current text/)).not.toBeNull();
    expect(onRestore).toHaveBeenCalledWith("guitar");
    expect(screen.getByRole("button", { name: "Restore" })).not.toBeNull();
  });

  test("an accepted restore applies the version", async () => {
    const storage = new MemoryStorage();
    seed(storage, [{ id: "a", text: "guitar", at: AT, kind: "auto" }]);
    const onRestore = vi.fn(async () => "replaced" as ReplaceOutcome);
    renderDrawer(storage, { onRestore });

    fireEvent.click(await screen.findByRole("button", { name: "Restore" }));

    await waitFor(() => expect(onRestore).toHaveBeenCalledWith("guitar"));
    expect(screen.queryByText(/Couldn’t restore/)).toBeNull();
  });

  test("a version kept by an earlier release is listed like any other", async () => {
    const storage = new MemoryStorage();
    seed(storage, [{ id: "a", text: "guitar", at: AT, kind: "manual", pinned: true }]);
    renderDrawer(storage);

    await screen.findByText("guitar");
    // the list has one action per version, besides closing the panel
    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual([
      "Close",
      "Restore",
    ]);
  });

  test("a corrupt timeline explains itself and can be reset", async () => {
    const storage = new MemoryStorage();
    storage.setItem(versionsKey("doc"), "{broken");
    renderDrawer(storage);

    expect(await screen.findByText(/couldn’t be read/)).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Delete all history" }));

    // the destructive reset is a two-step confirm
    expect(screen.getByText("Delete every version?")).not.toBeNull();
    expect(storage.getItem(versionsKey("doc"))).toBe("{broken");
    expect(screen.getByRole("button", { name: "Delete all versions" })).toBe(
      document.activeElement,
    );

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("button", { name: "Delete all history" })).toBe(document.activeElement);

    fireEvent.click(screen.getByRole("button", { name: "Delete all history" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete all versions" }));

    expect(await screen.findByText("No versions yet.")).not.toBeNull();
    expect(screen.getByRole("heading", { name: "Version history" })).toBe(document.activeElement);
    await waitFor(() =>
      expect(storage.getItem(versionsKey("doc"))).toBe('{"version":1,"entries":[]}'),
    );
  });
});
