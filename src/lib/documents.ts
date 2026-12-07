import type { JSONContent } from "@tiptap/core";
import type { Schema } from "@tiptap/pm/model";

import { asRecord, asString } from "@/lib/json";
import { letterCountOf, readsBothWays } from "@/lib/letters";
import { localId } from "@/lib/local-id";
import { textToDoc } from "@/lib/share-link";
import { readRaw, storageKeys } from "@/lib/storage";
import type { StorageLike } from "@/lib/storage";
import { applyStorageWrites } from "@/lib/storage-transaction";
import { emptyVersions, readVersions, versionsBytes, versionsKey } from "@/lib/versions";
import type { Version, VersionsState } from "@/lib/versions";

// The local document model. One small index lists the documents; each
// document's current text and TipTap JSON live under its own key, and its
// timeline under a third. Per-document keys keep a save (and a cross-tab
// conflict) local to the document being edited.

export const DOCS_INDEX_KEY = "palindromaker:docs:v1";
export const MAX_DOCUMENTS = 100;
export const PREVIEW_LENGTH = 120;

export const docKey = (id: string): string => `palindromaker:doc:${id}:v1`;

export interface DocumentMeta {
  id: string;
  // null means the display title is derived from the preview
  title: string | null;
  preview: string;
  isPalindrome: boolean;
  letterCount: number;
  textLength: number;
  createdAt: string;
  updatedAt: string;
  starred: boolean;
  versionCount: number;
  versionBytes: number;
}

export interface DocumentsIndex {
  version: 1;
  documents: DocumentMeta[];
  lastBackupAt: string | null;
}

export interface StoredDocument {
  version: 1;
  text: string;
  doc: JSONContent;
}

export interface DocumentModel {
  id: string;
  title: string | null;
  createdAt: string;
  updatedAt: string;
  starred: boolean;
  text: string;
  versions: Version[];
}

export interface DocumentSnapshot {
  id: string;
  meta: DocumentMeta | null;
  stored: StoredDocument;
  versions: VersionsState;
}

export const emptyIndex = (): DocumentsIndex => ({
  version: 1,
  documents: [],
  lastBackupAt: null,
});

export const previewOf = (text: string): string => {
  const collapsed = text.replace(/\s+/g, " ").trim();
  if (collapsed.length <= PREVIEW_LENGTH) return collapsed;
  return `${Array.from(collapsed)
    .slice(0, PREVIEW_LENGTH - 1)
    .join("")}…`;
};

const isDate = (value: unknown): value is string =>
  typeof value === "string" && !Number.isNaN(Date.parse(value));

const count = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0;

export const parseMeta = (value: unknown): DocumentMeta | null => {
  const meta = asRecord(value);
  if (!meta) return null;
  const id = asString(meta.id);
  const createdAt = asString(meta.createdAt);
  const updatedAt = asString(meta.updatedAt);
  if (!id || !isDate(createdAt) || !isDate(updatedAt)) return null;
  const title = meta.title === null || meta.title === undefined ? null : asString(meta.title);
  if (title === undefined) return null;
  return {
    id,
    title: title === "" ? null : title,
    preview: asString(meta.preview) ?? "",
    isPalindrome: meta.isPalindrome === true,
    letterCount: count(meta.letterCount),
    textLength: count(meta.textLength),
    createdAt,
    updatedAt,
    starred: meta.starred === true,
    versionCount: count(meta.versionCount),
    versionBytes: count(meta.versionBytes),
  };
};

export const parseIndex = (value: unknown): DocumentsIndex | null => {
  const index = asRecord(value);
  if (!index || index.version !== 1 || !Array.isArray(index.documents)) return null;
  const documents: DocumentMeta[] = [];
  const seen = new Set<string>();
  for (const entry of index.documents) {
    const meta = parseMeta(entry);
    if (!meta || seen.has(meta.id)) continue;
    seen.add(meta.id);
    documents.push(meta);
  }
  return {
    version: 1,
    documents,
    lastBackupAt: isDate(index.lastBackupAt) ? index.lastBackupAt : null,
  };
};

export interface IndexRead {
  index: DocumentsIndex;
  corrupt: boolean;
  raw: string | null;
}

export const readIndex = (storage: StorageLike | null): IndexRead => {
  const raw = readRaw(storage, DOCS_INDEX_KEY);
  if (raw === null) return { index: emptyIndex(), corrupt: false, raw: null };
  try {
    const index = parseIndex(JSON.parse(raw));
    return index ? { index, corrupt: false, raw } : { index: emptyIndex(), corrupt: true, raw };
  } catch {
    return { index: emptyIndex(), corrupt: true, raw };
  }
};

export const writeIndex = (storage: StorageLike | null, index: DocumentsIndex): boolean => {
  if (!storage) return false;
  try {
    storage.setItem(DOCS_INDEX_KEY, JSON.stringify(index));
    return true;
  } catch {
    return false;
  }
};

const isStoredDocument = (value: unknown): value is StoredDocument => {
  const stored = asRecord(value);
  if (!stored || stored.version !== 1) return false;
  if (typeof stored.text !== "string") return false;
  const doc = asRecord(stored.doc);
  return !!doc && doc.type === "doc" && Array.isArray(doc.content);
};

export const readDocument = (
  storage: StorageLike | null,
  id: string,
  schema: Schema,
): StoredDocument | null => {
  if (!storage) return null;
  const raw = readRaw(storage, docKey(id));
  if (raw === null) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isStoredDocument(parsed)) return null;
    schema.nodeFromJSON(parsed.doc).check();
    return parsed;
  } catch {
    return null;
  }
};

// The text alone, without the schema: the library's Read action and the
// backup need it, but they never render the TipTap JSON.
export const readDocumentText = (storage: StorageLike | null, id: string): string | null => {
  if (!storage) return null;
  const raw = readRaw(storage, docKey(id));
  if (raw === null) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isStoredDocument(parsed) ? parsed.text : null;
  } catch {
    return null;
  }
};

// The raw reading of a stored doc JSON (the migration's legacy key). The
// schema rejects anything the editor could not render.
export const docTextFromJson = (schema: Schema, json: unknown): string | null => {
  const doc = asRecord(json);
  if (!doc || doc.type !== "doc" || !Array.isArray(doc.content)) return null;
  try {
    const node = schema.nodeFromJSON(json as JSONContent);
    node.check();
    return node.textBetween(0, node.content.size, "\n");
  } catch {
    return null;
  }
};

export const upsertMeta = (documents: DocumentMeta[], meta: DocumentMeta): DocumentMeta[] => {
  const existing = documents.findIndex((entry) => entry.id === meta.id);
  if (existing < 0) return [...documents, meta];
  return documents.map((entry) => (entry.id === meta.id ? meta : entry));
};

const removeOldest = (documents: DocumentMeta[], protectId?: string): DocumentMeta | null => {
  const candidates = documents.filter((entry) => !entry.starred && entry.id !== protectId);
  if (candidates.length === 0) return null;
  return candidates.reduce((oldest, entry) =>
    Date.parse(entry.updatedAt) < Date.parse(oldest.updatedAt) ||
    (entry.updatedAt === oldest.updatedAt && entry.id < oldest.id)
      ? entry
      : oldest,
  );
};

const pruneDocuments = (
  documents: DocumentMeta[],
  protectId?: string,
): { documents: DocumentMeta[]; removed: DocumentMeta[] } => {
  const kept = [...documents];
  const removed: DocumentMeta[] = [];
  while (kept.length > MAX_DOCUMENTS) {
    const oldest = removeOldest(kept, protectId);
    if (!oldest) break;
    removed.push(oldest);
    kept.splice(kept.indexOf(oldest), 1);
  }
  return { documents: kept, removed };
};

// The index to write after pruning the oldest unstarred documents, together
// with the key removals. A starred-only library may exceed the cap rather
// than delete something the user saved.
const prepareIndex = (
  index: DocumentsIndex,
  protectId?: string,
): { index: DocumentsIndex; writes: Record<string, string | null> } => {
  const pruned = pruneDocuments(index.documents, protectId);
  const next: DocumentsIndex = { ...index, documents: pruned.documents };
  const writes: Record<string, string | null> = { [DOCS_INDEX_KEY]: JSON.stringify(next) };
  for (const removed of pruned.removed) {
    writes[docKey(removed.id)] = null;
    writes[versionsKey(removed.id)] = null;
  }
  return { index: next, writes };
};

const metaFor = ({
  id,
  text,
  at,
  starred,
  versions,
}: {
  id: string;
  text: string;
  at: string;
  starred: boolean;
  versions: VersionsState;
}): DocumentMeta => ({
  id,
  title: null,
  preview: previewOf(text),
  isPalindrome: readsBothWays(text),
  letterCount: letterCountOf(text),
  textLength: text.length,
  createdAt: at,
  updatedAt: at,
  starred,
  versionCount: versions.entries.length,
  versionBytes: versionsBytes(versions),
});

export interface DocumentsStore {
  index: () => IndexRead;
  read: (id: string, schema: Schema) => StoredDocument | null;
  readText: (id: string) => string | null;
  meta: (id: string) => DocumentMeta | null;
  listModels: () => DocumentModel[];
  create: (options: { text: string; index: boolean; protectId?: string }) => string;
  updateFromEditor: (id: string, facts: { text: string; isPalindrome: boolean }) => void;
  updateVersionMeta: (id: string, counts: { count: number; bytes: number }) => void;
  rename: (id: string, title: string) => DocumentMeta | null;
  setStarred: (id: string, starred: boolean) => boolean;
  markBackedUp: (at: string) => boolean;
  remove: (id: string) => DocumentSnapshot | null;
  restore: (snapshot: DocumentSnapshot) => boolean;
  importAll: (models: readonly DocumentModel[], at: string, protectId?: string) => boolean;
  reset: () => boolean;
  clear: () => boolean;
}

export const documentsFor = (storage: StorageLike | null): DocumentsStore => {
  const readText = (id: string) => readDocumentText(storage, id);
  const meta = (id: string) =>
    readIndex(storage).index.documents.find((entry) => entry.id === id) ?? null;

  const ensureMeta = (id: string, at: string): DocumentMeta | null => {
    const existing = meta(id);
    if (existing) return existing;
    const text = readText(id);
    if (text === null) return null;
    const versions = readVersions(storage, id).state;
    return metaFor({ id, text, at, starred: false, versions });
  };

  return {
    index: () => readIndex(storage),
    read: (id, schema) => readDocument(storage, id, schema),
    readText,
    meta,
    listModels() {
      const { index, corrupt } = readIndex(storage);
      if (corrupt) return [];
      const models: DocumentModel[] = [];
      for (const entry of index.documents) {
        const text = readText(entry.id);
        if (text === null) continue;
        models.push({
          id: entry.id,
          title: entry.title,
          createdAt: entry.createdAt,
          updatedAt: entry.updatedAt,
          starred: entry.starred,
          text,
          versions: readVersions(storage, entry.id).state.entries,
        });
      }
      return models;
    },
    create({ text, index: withIndex, protectId }) {
      const id = localId();
      if (storage) {
        const at = new Date().toISOString();
        const versions = emptyVersions();
        const writes: Record<string, string | null> = {
          [docKey(id)]: JSON.stringify({
            version: 1,
            text,
            doc: textToDoc(text),
          } satisfies StoredDocument),
        };
        const current = readIndex(storage);
        if (withIndex && !current.corrupt) {
          const prepared = prepareIndex(
            {
              ...current.index,
              documents: upsertMeta(
                current.index.documents,
                metaFor({ id, text, at, starred: false, versions }),
              ),
            },
            protectId,
          );
          Object.assign(writes, prepared.writes);
        }
        applyStorageWrites(storage, writes);
      }
      return id;
    },
    updateFromEditor(id, { text, isPalindrome }) {
      if (!storage) return;
      const at = new Date().toISOString();
      const { index, corrupt } = readIndex(storage);
      if (corrupt) return;
      const existing = index.documents.find((entry) => entry.id === id);
      // an untouched pending document (the sample, a blank New) does not join
      // the library until it has letters
      if (!existing && letterCountOf(text) === 0) return;
      const versions = readVersions(storage, id).state;
      const base = existing ?? metaFor({ id, text, at, starred: false, versions });
      const next: DocumentMeta = {
        ...base,
        preview: previewOf(text),
        isPalindrome,
        letterCount: letterCountOf(text),
        textLength: text.length,
        updatedAt: at,
        versionCount: versions.entries.length,
        versionBytes: versionsBytes(versions),
      };
      applyStorageWrites(
        storage,
        prepareIndex({
          ...index,
          documents: upsertMeta(index.documents, next),
        }).writes,
      );
    },
    updateVersionMeta(id, { count, bytes }) {
      if (!storage) return;
      const { index, corrupt } = readIndex(storage);
      if (corrupt) return;
      const existing = index.documents.find((entry) => entry.id === id);
      if (!existing) return;
      applyStorageWrites(
        storage,
        prepareIndex({
          ...index,
          documents: upsertMeta(index.documents, {
            ...existing,
            versionCount: count,
            versionBytes: bytes,
          }),
        }).writes,
      );
    },
    rename(id, rawTitle) {
      if (!storage) return null;
      const at = new Date().toISOString();
      const { index, corrupt } = readIndex(storage);
      if (corrupt) return null;
      const existing = index.documents.find((entry) => entry.id === id) ?? ensureMeta(id, at);
      if (!existing) return null;
      const trimmed = rawTitle.trim();
      const next: DocumentMeta = {
        ...existing,
        title: trimmed === "" ? null : trimmed,
        updatedAt: at,
      };
      applyStorageWrites(
        storage,
        prepareIndex({
          ...index,
          documents: upsertMeta(index.documents, next),
        }).writes,
      );
      return next;
    },
    setStarred(id, starred) {
      if (!storage) return false;
      const at = new Date().toISOString();
      const { index, corrupt } = readIndex(storage);
      if (corrupt) return false;
      const existing = index.documents.find((entry) => entry.id === id) ?? ensureMeta(id, at);
      if (!existing) return false;
      if (existing.starred === starred) return true;
      applyStorageWrites(
        storage,
        prepareIndex({
          ...index,
          documents: upsertMeta(index.documents, { ...existing, starred }),
        }).writes,
      );
      return true;
    },
    markBackedUp(at) {
      if (!storage) return false;
      const { index, corrupt } = readIndex(storage);
      if (corrupt) return false;
      return writeIndex(storage, { ...index, lastBackupAt: at });
    },
    remove(id) {
      if (!storage) return null;
      const stored = (() => {
        const raw = readRaw(storage, docKey(id));
        if (raw === null) return null;
        try {
          const parsed: unknown = JSON.parse(raw);
          return isStoredDocument(parsed) ? parsed : null;
        } catch {
          return null;
        }
      })();
      const versions = readVersions(storage, id).state;
      const existing = meta(id);
      if (!stored && !existing) return null;
      const { index } = readIndex(storage);
      const writes: Record<string, string | null> = {
        [docKey(id)]: null,
        [versionsKey(id)]: null,
      };
      if (!readIndex(storage).corrupt) {
        writes[DOCS_INDEX_KEY] = JSON.stringify({
          ...index,
          documents: index.documents.filter((entry) => entry.id !== id),
        });
      }
      if (!applyStorageWrites(storage, writes)) return null;
      return {
        id,
        meta: existing,
        stored: stored ?? { version: 1, text: "", doc: textToDoc("") },
        versions,
      };
    },
    restore(snapshot) {
      if (!storage) return false;
      const { index, corrupt } = readIndex(storage);
      if (corrupt) return false;
      const documents = snapshot.meta
        ? upsertMeta(index.documents, snapshot.meta)
        : index.documents;
      // an undo must not prune the document it is putting back
      const prepared = prepareIndex({ ...index, documents }, snapshot.id);
      const writes: Record<string, string | null> = {
        [docKey(snapshot.id)]: JSON.stringify(snapshot.stored),
        [versionsKey(snapshot.id)]: JSON.stringify(snapshot.versions),
        ...prepared.writes,
      };
      return applyStorageWrites(storage, writes);
    },
    importAll(models, at, protectId) {
      if (!storage) return false;
      const current = readIndex(storage);
      if (current.corrupt) return false;
      const writes: Record<string, string | null> = {};
      let documents = current.index.documents;
      for (const model of models) {
        const stored: StoredDocument = {
          version: 1,
          text: model.text,
          doc: textToDoc(model.text),
        };
        const versions: VersionsState = { version: 1, entries: model.versions };
        writes[docKey(model.id)] = JSON.stringify(stored);
        writes[versionsKey(model.id)] = JSON.stringify(versions);
        documents = upsertMeta(
          documents,
          metaFor({
            id: model.id,
            text: model.text,
            at,
            starred: model.starred,
            versions,
          }),
        );
        // keep the imported timestamps and title
        documents = upsertMeta(documents, {
          ...documents.find((entry) => entry.id === model.id)!,
          title: model.title,
          createdAt: model.createdAt,
          updatedAt: model.updatedAt,
        });
      }
      const prepared = prepareIndex({ ...current.index, documents }, protectId);
      Object.assign(writes, prepared.writes);
      return applyStorageWrites(storage, writes);
    },
    reset() {
      if (!storage) return false;
      return writeIndex(storage, emptyIndex());
    },
    clear() {
      if (!storage) return false;
      // A corrupt index cannot name its documents, so remove every
      // per-document key by prefix: otherwise "reset" leaves the content
      // orphaned in storage forever.
      const writes: Record<string, string | null> = { [DOCS_INDEX_KEY]: null };
      for (const key of storageKeys(storage)) {
        if (key.startsWith("palindromaker:doc:") || key.startsWith("palindromaker:versions:")) {
          writes[key] = null;
        }
      }
      return applyStorageWrites(storage, writes);
    },
  };
};
