import { readJson } from "@/lib/storage";
import type { StorageLike } from "@/lib/storage";

// Per-window document pointers. localStorage is shared by every window, but
// sessionStorage belongs to one window, so each window remembers the document
// it is editing and the pending document it created without stealing the
// other window's pending cleanup.
export const WINDOW_SESSION_KEY = "palindromaker:window:v1";

export interface WindowSessionState {
  currentDocId?: string;
  pendingDocId?: string;
}

export interface WindowSessionStore {
  read: () => WindowSessionState;
  // an empty string clears that pointer; omitted keys are left alone
  write: (patch: WindowSessionState) => void;
}

const decode = (storage: StorageLike | null): WindowSessionState => {
  const parsed = readJson(storage, WINDOW_SESSION_KEY);
  if (typeof parsed !== "object" || parsed === null) return {};
  const { currentDocId, pendingDocId } = parsed as {
    currentDocId?: unknown;
    pendingDocId?: unknown;
  };
  const state: WindowSessionState = {};
  if (typeof currentDocId === "string" && currentDocId !== "") state.currentDocId = currentDocId;
  if (typeof pendingDocId === "string" && pendingDocId !== "") state.pendingDocId = pendingDocId;
  return state;
};

const cleaned = (value: string | undefined): string | undefined =>
  value === undefined || value === "" ? undefined : value;

export const windowSessionFor = (storage: StorageLike | null): WindowSessionStore => ({
  read: () => decode(storage),
  write: (patch) => {
    if (!storage) return;
    const current = decode(storage);
    const next: WindowSessionState = {
      currentDocId:
        patch.currentDocId === undefined ? current.currentDocId : cleaned(patch.currentDocId),
      pendingDocId:
        patch.pendingDocId === undefined ? current.pendingDocId : cleaned(patch.pendingDocId),
    };
    try {
      if (next.currentDocId === undefined && next.pendingDocId === undefined) {
        storage.removeItem(WINDOW_SESSION_KEY);
        return;
      }
      const stored: Record<string, string> = {};
      if (next.currentDocId !== undefined) stored.currentDocId = next.currentDocId;
      if (next.pendingDocId !== undefined) stored.pendingDocId = next.pendingDocId;
      storage.setItem(WINDOW_SESSION_KEY, JSON.stringify(stored));
    } catch {
      // storage full or blocked: best effort, keep going
    }
  },
});
