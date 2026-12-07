import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
    onSaveVersion = () => {},
    onRestore = () => {},
  }: { open?: boolean; onSaveVersion?: () => void; onRestore?: (text: string) => void } = {},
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

  test("lists the timeline newest first and restores a version", () => {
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

    expect(screen.getByRole("region", { name: "Version history" })).not.toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: "Restore" })[0]!);

    expect(onRestore).toHaveBeenCalledWith("guitar solo");
  });

  test("Save version asks the editor to record the current text", () => {
    const onSaveVersion = vi.fn();
    renderDrawer(new MemoryStorage(), { onSaveVersion });

    fireEvent.click(screen.getByRole("button", { name: "Save version" }));

    expect(onSaveVersion).toHaveBeenCalledTimes(1);
  });

  test("a corrupt timeline explains itself and can be cleared", () => {
    const storage = new MemoryStorage();
    storage.setItem(versionsKey("doc"), "{broken");
    renderDrawer(storage);

    expect(screen.getByText(/couldn’t be read/)).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Clear history" }));

    expect(screen.getByText("No versions yet.")).not.toBeNull();
    expect(storage.getItem(versionsKey("doc"))).toBe('{"version":1,"entries":[]}');
  });
});
