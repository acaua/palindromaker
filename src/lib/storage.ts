// The one module that touches the global storage object. Everything that
// reads or writes localStorage takes the value from here instead of
// reaching for the global itself, so tests can inject their own — and so a
// browser that blocks site storage cannot take the app down before it
// renders.
// The minimal read/write surface, plus optional enumeration: localStorage has
// length/key, while the in-memory test doubles may not. Callers that need to
// find orphaned keys (a library reset) use `storageKeys()` and get an empty
// list when the storage cannot enumerate.
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  readonly length?: number;
  key?: (index: number) => string | null;
}

// every key in the storage, or [] when it cannot enumerate; used by the
// document model to remove per-document keys a corrupt index can no longer name
export const storageKeys = (storage: StorageLike | null): string[] => {
  if (!storage) return [];
  try {
    const { length, key } = storage;
    if (typeof length !== "number" || typeof key !== "function") return [];
    const keys: string[] = [];
    for (let index = 0; index < length; index += 1) {
      try {
        const value = key.call(storage, index);
        if (value !== null) keys.push(value);
      } catch {
        return keys;
      }
    }
    return keys;
  } catch {
    return [];
  }
};

// the browser's localStorage, or null when it cannot be used. Reading
// window.localStorage *throws* (rather than returning null) when the
// browser blocks site storage — inside an iframe, or with cookies
// disabled — so every call site goes through here.
export const localStorageOrNull = (): StorageLike | null => {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
};

// sessionStorage is per tab/window: the app keeps the one document this
// window is looking at there so two windows can edit different palindromes.
export const sessionStorageOrNull = (): StorageLike | null => {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null;
  }
};

// the raw stored string, or null when storage is unavailable, the key is
// absent, or reading it fails
export const readRaw = (storage: Pick<Storage, "getItem"> | null, key: string): string | null => {
  if (!storage) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
};

// reads and parses a stored value; undefined when there is nothing to read
// or the value is not JSON — callers fall back to their own defaults
export const readJson = (storage: Pick<Storage, "getItem"> | null, key: string): unknown => {
  const raw = readRaw(storage, key);
  if (raw === null) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
};
