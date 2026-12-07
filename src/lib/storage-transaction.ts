import { readRaw } from "@/lib/storage";
import type { StorageLike } from "@/lib/storage";

// Apply several key writes (null removes) as one unit: if any write throws
// (quota, blocked storage), every key is restored to the value it had before.
// Imports and deletes touch many keys in the per-document store; this is what
// keeps them from leaving half a library behind.
export const applyStorageWrites = (
  storage: StorageLike,
  writes: Record<string, string | null>,
): boolean => {
  const previous = new Map<string, string | null>();
  for (const key of Object.keys(writes)) previous.set(key, readRaw(storage, key));
  try {
    for (const [key, value] of Object.entries(writes)) {
      if (value === null) storage.removeItem(key);
      else storage.setItem(key, value);
    }
    return true;
  } catch {
    for (const [key, value] of previous) {
      try {
        if (value === null) storage.removeItem(key);
        else storage.setItem(key, value);
      } catch {
        // storage is refusing everything; nothing else can be done
      }
    }
    return false;
  }
};
