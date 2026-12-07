import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";

import { AppEnvironmentProvider } from "@/components/app-environment-context";
import HistoryDrawer from "@/components/history-drawer";
import { openAppEnvironment } from "@/lib/app-environment";
import { versionsKey } from "@/lib/versions";
import { MemoryStorage } from "@/test/storages";

const AT = "2026-12-07T10:00:00.000Z";

const renderDrawer = (
  storage: MemoryStorage,
  {
    open = true,
    onSaveVersion = async () => true,
    onRestore = () => {},
  }: {
    open?: boolean;
    onSaveVersion?: () => Promise<boolean>;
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

afterEach(cleanup);

describe("HistoryDrawer", () => {
  test("closed renders nothing", () => {
    const { container } = renderDrawer(new MemoryStorage(), { open: false });
    expect(container.firstChild).toBeNull();
  });

  test("lists the timeline newest first and restores a version", async () => {
    const storage = new MemoryStorage();
    storage.setItem(
      versionsKey("doc"),
      JSON.stringify({
        version: 1,
        entries: [
          { id: "a", text: "guitar", at: AT, kind: "auto" },
          { id: "b", text: "guitar solo", at: "2026-12-07T11:00:00.000Z", kind: "manual" },
        ],
      }),
    );
    const onRestore = vi.fn();
    renderDrawer(storage, { onRestore });

    expect(await screen.findByRole("region", { name: "Version history" })).not.toBeNull();
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Restore" })).toHaveLength(2));
    // the newest saved version is compared with the current text
    expect(screen.getByText(/\+ spoon/)).not.toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: "Restore" })[0]!);

    await waitFor(() => expect(onRestore).toHaveBeenCalledWith("guitar solo"));
  });

  test("Save version asks the editor to record the current text", async () => {
    const onSaveVersion = vi.fn(async () => true);
    renderDrawer(new MemoryStorage(), { onSaveVersion });

    fireEvent.click(screen.getByRole("button", { name: "Save version" }));

    await waitFor(() => expect(onSaveVersion).toHaveBeenCalledTimes(1));
  });

  test("a corrupt timeline explains itself and can be cleared", async () => {
    const storage = new MemoryStorage();
    storage.setItem(versionsKey("doc"), "{broken");
    renderDrawer(storage);

    expect(await screen.findByText(/couldn’t be read/)).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Clear history" }));

    expect(await screen.findByText("No versions yet.")).not.toBeNull();
    await waitFor(() =>
      expect(storage.getItem(versionsKey("doc"))).toBe('{"version":1,"entries":[]}'),
    );
  });
});
