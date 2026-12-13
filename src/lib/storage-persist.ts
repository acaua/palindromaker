// Best-effort request for persistent browser storage. Chrome/Edge may grant
// it silently; Firefox may prompt; Safari may ignore it. A denial is not an
// error: the backup remains the only durable copy.
export interface StorageManagerLike {
  persist?: () => Promise<boolean>;
}

export const requestPersistentStorage = async (
  manager: StorageManagerLike | null | undefined = typeof navigator === "undefined"
    ? null
    : (navigator.storage as StorageManagerLike | undefined),
): Promise<boolean> => {
  if (!manager?.persist) return false;
  try {
    return await manager.persist();
  } catch {
    return false;
  }
};
