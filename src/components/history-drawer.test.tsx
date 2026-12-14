import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";

import { AppEnvironmentProvider } from "@/components/app-environment-context";
import HistoryDrawer from "@/components/history-drawer";
import { openAppEnvironment } from "@/lib/app-environment";
import { versionsKey } from "@/lib/versions";
import type { AppendOutcome } from "@/lib/versions";
import { MemoryStorage } from "@/test/storages";

const AT = "2026-12-07T10:00:00.000Z";

const renderDrawer = (
  storage: MemoryStorage,
  {
    open = true,
    onSaveVersion = async () => "saved" as AppendOutcome,
    onRestore = () => {},
  }: {
    open?: boolean;
    onSaveVersion?: () => Promise<AppendOutcome>;
    onRestore?: (text: string) => void;
  } = {},
) => {
  const environment = openAppEnvironment({ storage, detectedLanguages: null });
  return render(
    <AppEnvironmentProvider environment={environment}>
      <HistoryDrawer
        docId="doc"
        open={open}
        onClose={() => {}}
        currentText="spoon"
        onSaveVersion={onSaveVersion}
        onRestore={onRestore}
      />
    </AppEnvironmentProvider>,
  );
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

  test("a restored version is not applied when the current text cannot be kept", async () => {
    const storage = new MemoryStorage();
    seed(storage, [{ id: "a", text: "guitar", at: AT, kind: "auto" }]);
    const onRestore = vi.fn();
    const onSaveVersion = vi.fn(async () => "failed" as AppendOutcome);
    renderDrawer(storage, { onRestore, onSaveVersion });

    fireEvent.click(await screen.findByRole("button", { name: "Restore" }));

    expect(await screen.findByText(/Couldn’t restore: a copy of the current text/)).not.toBeNull();
    expect(onSaveVersion).toHaveBeenCalledTimes(1);
    expect(onRestore).not.toHaveBeenCalled();
  });

  test("a duplicate snapshot still allows the restore", async () => {
    const storage = new MemoryStorage();
    seed(storage, [{ id: "a", text: "guitar", at: AT, kind: "auto" }]);
    const onRestore = vi.fn();
    renderDrawer(storage, {
      onRestore,
      onSaveVersion: async () => "present" as AppendOutcome,
    });

    fireEvent.click(await screen.findByRole("button", { name: "Restore" }));

    await waitFor(() => expect(onRestore).toHaveBeenCalledWith("guitar"));
  });

  test("Save version asks the editor to record the current text", async () => {
    const onSaveVersion = vi.fn(async () => "saved" as AppendOutcome);
    renderDrawer(new MemoryStorage(), { onSaveVersion });

    fireEvent.click(screen.getByRole("button", { name: "Keep version" }));

    await waitFor(() => expect(onSaveVersion).toHaveBeenCalledTimes(1));
  });

  test("a kept version is marked and survives Clear", async () => {
    const storage = new MemoryStorage();
    seed(storage, [
      { id: "a", text: "guitar", at: AT, kind: "auto" },
      {
        id: "b",
        text: "guitar solo",
        at: "2026-12-07T11:00:00.000Z",
        kind: "manual",
        pinned: true,
      },
    ]);
    renderDrawer(storage);

    expect(await screen.findByText("Kept")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Clear versions that aren’t kept" }));
    expect(screen.getByRole("button", { name: "Clear them" })).toBe(document.activeElement);
    fireEvent.click(screen.getByRole("button", { name: "Clear them" }));

    await waitFor(() => expect(screen.getAllByRole("button", { name: "Restore" })).toHaveLength(1));
    expect(screen.getByText("Kept")).not.toBeNull();
    expect(screen.getByRole("heading", { name: "Version history" })).toBe(document.activeElement);
  });

  test("Clear is hidden when every version is kept", async () => {
    const storage = new MemoryStorage();
    seed(storage, [{ id: "a", text: "guitar", at: AT, kind: "manual", pinned: true }]);
    renderDrawer(storage);

    expect(await screen.findByText("Kept")).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Clear versions that aren’t kept" })).toBeNull();
  });

  test("a corrupt timeline explains itself and can be reset", async () => {
    const storage = new MemoryStorage();
    storage.setItem(versionsKey("doc"), "{broken");
    renderDrawer(storage);

    expect(await screen.findByText(/couldn’t be read/)).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Delete all history" }));

    // the destructive reset is a two-step confirm, like Clear
    expect(screen.getByText("Delete every version, including kept ones?")).not.toBeNull();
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
