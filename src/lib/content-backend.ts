import { docKey, versionsKey } from "@/lib/content-keys";
import { applyStorageWrites } from "@/lib/storage-transaction";
import { readRaw, storageKeys } from "@/lib/storage";
import type { StorageLike } from "@/lib/storage";

// Document bodies and timelines are JSON strings in two stores. The index and
// preferences stay in localStorage: the library must render synchronously,
// and those values are tiny. IndexedDB is where a library of 500 documents
// actually fits, and the localStorage keys remain as the legacy read path
// until a document is touched.
export interface ContentWrite {
  id: string;
  // undefined leaves the value alone; null removes it
  doc?: string | null;
  versions?: string | null;
}

export interface ContentBackend {
  readDoc: (id: string) => Promise<string | null>;
  writeDoc: (id: string, json: string) => Promise<boolean>;
  removeDoc: (id: string) => Promise<boolean>;
  readVersions: (id: string) => Promise<string | null>;
  writeVersions: (id: string, json: string) => Promise<boolean>;
  removeVersions: (id: string) => Promise<boolean>;
  // import and restore write several documents as one unit; the local
  // fallback rolls back and IndexedDB uses one transaction
  writeBatch: (writes: readonly ContentWrite[]) => Promise<boolean>;
  clear: () => Promise<boolean>;
}

const isContentKey = (key: string): boolean =>
  key.startsWith("palindromaker:doc:") || key.startsWith("palindromaker:versions:");

// The synchronous fallback and the test backend: same keys and semantics as
// the old single-key store, wrapped in promises so callers can be backend
// agnostic. A blocked or full storage reports failure instead of throwing.
export const localBackend = (storage: StorageLike | null): ContentBackend => {
  const read = async (key: string): Promise<string | null> => readRaw(storage, key);
  const write = async (key: string, json: string): Promise<boolean> => {
    if (!storage) return false;
    try {
      storage.setItem(key, json);
      return true;
    } catch {
      return false;
    }
  };
  const remove = async (key: string): Promise<boolean> => {
    if (!storage) return false;
    try {
      storage.removeItem(key);
      return true;
    } catch {
      return false;
    }
  };
  return {
    readDoc: (id) => read(docKey(id)),
    writeDoc: (id, json) => write(docKey(id), json),
    removeDoc: (id) => remove(docKey(id)),
    readVersions: (id) => read(versionsKey(id)),
    writeVersions: (id, json) => write(versionsKey(id), json),
    removeVersions: (id) => remove(versionsKey(id)),
    writeBatch: async (writes) => {
      if (!storage) return false;
      const changes: Record<string, string | null> = {};
      for (const entry of writes) {
        if (entry.doc !== undefined) changes[docKey(entry.id)] = entry.doc;
        if (entry.versions !== undefined) changes[versionsKey(entry.id)] = entry.versions;
      }
      return applyStorageWrites(storage, changes);
    },
    clear: async () => {
      if (!storage) return false;
      try {
        for (const key of storageKeys(storage)) {
          if (isContentKey(key)) storage.removeItem(key);
        }
        return true;
      } catch {
        return false;
      }
    },
  };
};

export const CONTENT_DB_NAME = "palindromaker:contents";
export const CONTENT_DB_VERSION = 1;
export const CONTENT_DOC_STORE = "docs";
export const CONTENT_VERSION_STORE = "versions";

const DB_NAME = CONTENT_DB_NAME;
const DB_VERSION = CONTENT_DB_VERSION;
const DOC_STORE = CONTENT_DOC_STORE;
const VERSION_STORE = CONTENT_VERSION_STORE;

const requestResult = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const transactionDone = (transaction: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });

const openDatabase = (factory: IDBFactory): Promise<IDBDatabase | null> =>
  new Promise((resolve) => {
    const createStores = (database: IDBDatabase) => {
      if (!database.objectStoreNames.contains(DOC_STORE)) database.createObjectStore(DOC_STORE);
      if (!database.objectStoreNames.contains(VERSION_STORE)) {
        database.createObjectStore(VERSION_STORE);
      }
    };
    const open = (version?: number): void => {
      let request: IDBOpenDBRequest;
      try {
        request = version === undefined ? factory.open(DB_NAME) : factory.open(DB_NAME, version);
      } catch {
        resolve(null);
        return;
      }
      request.onupgradeneeded = () => createStores(request.result);
      request.onsuccess = () => {
        const database = request.result;
        // a database created by an older/partial writer may have no stores;
        // a same-version open would never upgrade it, so bump it once
        if (
          !database.objectStoreNames.contains(DOC_STORE) ||
          !database.objectStoreNames.contains(VERSION_STORE)
        ) {
          const next = database.version + 1;
          database.close();
          open(next);
          return;
        }
        resolve(database);
      };
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    };
    open(DB_VERSION);
  });

const readValue = async (
  database: IDBDatabase,
  store: string,
  id: string,
): Promise<string | null> => {
  const transaction = database.transaction(store, "readonly");
  const value = await requestResult(transaction.objectStore(store).get(id));
  return typeof value === "string" ? value : null;
};

const writeValue = async (
  database: IDBDatabase,
  store: string,
  id: string,
  value: string,
): Promise<boolean> => {
  const transaction = database.transaction(store, "readwrite");
  transaction.objectStore(store).put(value, id);
  await transactionDone(transaction);
  return true;
};

const deleteValue = async (database: IDBDatabase, store: string, id: string): Promise<boolean> => {
  const transaction = database.transaction(store, "readwrite");
  transaction.objectStore(store).delete(id);
  await transactionDone(transaction);
  return true;
};

const writeBatchValues = async (
  database: IDBDatabase,
  writes: readonly ContentWrite[],
): Promise<boolean> => {
  const transaction = database.transaction([DOC_STORE, VERSION_STORE], "readwrite");
  const docs = transaction.objectStore(DOC_STORE);
  const versions = transaction.objectStore(VERSION_STORE);
  for (const entry of writes) {
    if (entry.doc === null) docs.delete(entry.id);
    else if (entry.doc !== undefined) docs.put(entry.doc, entry.id);
    if (entry.versions === null) versions.delete(entry.id);
    else if (entry.versions !== undefined) versions.put(entry.versions, entry.id);
  }
  await transactionDone(transaction);
  return true;
};

const clearStores = async (database: IDBDatabase): Promise<boolean> => {
  const transaction = database.transaction([DOC_STORE, VERSION_STORE], "readwrite");
  transaction.objectStore(DOC_STORE).clear();
  transaction.objectStore(VERSION_STORE).clear();
  await transactionDone(transaction);
  return true;
};

// IndexedDB first, the legacy localStorage key second. Reading a legacy
// document copies it across and then removes the local copy, so a library
// migrates as it is used (and completely on the first backup).
const idbBackend = (storage: StorageLike | null, factory: IDBFactory): ContentBackend => {
  const local = localBackend(storage);
  let database: Promise<IDBDatabase | null> | null = null;
  const open = (): Promise<IDBDatabase | null> => {
    database ??= openDatabase(factory);
    return database;
  };

  return {
    readDoc: async (id) => {
      const db = await open();
      if (!db) return local.readDoc(id);
      try {
        const value = await readValue(db, DOC_STORE, id);
        if (value !== null) return value;
        const legacy = await local.readDoc(id);
        if (legacy !== null) {
          try {
            if (await writeValue(db, DOC_STORE, id, legacy)) await local.removeDoc(id);
          } catch {
            // the legacy key still holds it; the next read retries
          }
        }
        return legacy;
      } catch {
        return local.readDoc(id);
      }
    },
    writeDoc: async (id, json) => {
      const db = await open();
      if (!db) return local.writeDoc(id, json);
      try {
        return await writeValue(db, DOC_STORE, id, json);
      } catch {
        return false;
      }
    },
    removeDoc: async (id) => {
      const db = await open();
      if (!db) return local.removeDoc(id);
      const idbOk = await deleteValue(db, DOC_STORE, id).catch(() => false);
      // the legacy copy is best effort; IndexedDB is the copy that matters
      await local.removeDoc(id);
      return idbOk;
    },
    readVersions: async (id) => {
      const db = await open();
      if (!db) return local.readVersions(id);
      try {
        const value = await readValue(db, VERSION_STORE, id);
        if (value !== null) return value;
        const legacy = await local.readVersions(id);
        if (legacy !== null) {
          try {
            if (await writeValue(db, VERSION_STORE, id, legacy)) await local.removeVersions(id);
          } catch {
            // the legacy key still holds it; the next read retries
          }
        }
        return legacy;
      } catch {
        return local.readVersions(id);
      }
    },
    writeVersions: async (id, json) => {
      const db = await open();
      if (!db) return local.writeVersions(id, json);
      try {
        return await writeValue(db, VERSION_STORE, id, json);
      } catch {
        return false;
      }
    },
    removeVersions: async (id) => {
      const db = await open();
      if (!db) return local.removeVersions(id);
      const idbOk = await deleteValue(db, VERSION_STORE, id).catch(() => false);
      await local.removeVersions(id);
      return idbOk;
    },
    writeBatch: async (writes) => {
      const db = await open();
      if (!db) return local.writeBatch(writes);
      try {
        return await writeBatchValues(db, writes);
      } catch {
        return false;
      }
    },
    clear: async () => {
      const db = await open();
      if (!db) return local.clear();
      try {
        const idbOk = await clearStores(db);
        await local.clear();
        return idbOk;
      } catch {
        return false;
      }
    },
  };
};

export const openContentBackend = ({
  storage,
  factory = typeof indexedDB === "undefined" ? null : indexedDB,
}: {
  storage: StorageLike | null;
  factory?: IDBFactory | null;
}): ContentBackend => (factory ? idbBackend(storage, factory) : localBackend(storage));
