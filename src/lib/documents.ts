import type { JSONContent } from "@tiptap/core";
import type { Schema } from "@tiptap/pm/model";

import { normalizeText } from "@/lib/check-palindrome";
import { localBackend } from "@/lib/content-backend";
import type { ContentBackend, ContentWrite } from "@/lib/content-backend";
import {
  JOURNAL_PREFIX,
  LEGACY_CONFLICT_PREFIX,
  TRASH_KEY,
  docKey,
  docRevisionKey,
} from "@/lib/content-keys";
import { clearJournal } from "@/lib/journal";
import { asRecord, asString } from "@/lib/json";
import { letterCountOf, readsBothWays } from "@/lib/letters";
import { localId } from "@/lib/local-id";
import { textToDoc } from "@/lib/share-link";
import { readRaw, storageKeys } from "@/lib/storage";
import type { StorageLike } from "@/lib/storage";
import { applyStorageWrites } from "@/lib/storage-transaction";
import {
  STORED_DOCUMENT_VERSION,
  parseStoredDocument,
  readStoredDocument,
} from "@/lib/stored-document";
import type { StoredDocument } from "@/lib/stored-document";
import { writeStoredDocument } from "@/lib/stored-write";
import { notifyIndexChanged } from "@/lib/store-events";
import { emptyVersions, readVersions, versionsBytes } from "@/lib/versions";
import type { Version, VersionsState } from "@/lib/versions";

// The local document model. One small index lists the documents; each
// document's current text and TipTap JSON live in the content backend
// (IndexedDB in the browser, localStorage as the fallback and the legacy read
// path), and its timeline under the same document id. Per-document content
// keeps a save (and a cross-tab conflict) local to the document being edited.

export const DOCS_INDEX_KEY = "palindromaker:docs:v1";
export const PREVIEW_LENGTH = 120;

export { docKey };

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
  // a favorite: only a mark, it changes nothing about how the document is kept
  starred: boolean;
  versionCount: number;
  versionBytes: number;
}

export interface DocumentsIndex {
  version: 1;
  documents: DocumentMeta[];
  lastBackupAt: string | null;
}

export type { StoredDocument };

export interface DocumentModel {
  id: string;
  title: string | null;
  createdAt: string;
  updatedAt: string;
  starred: boolean;
  text: string;
  versions: Version[];
  // true when the stored timeline exists but cannot be parsed; a backup must
  // report it rather than silently exporting an empty history
  versionsCorrupt?: boolean;
}

export interface DocumentSnapshot {
  id: string;
  meta: DocumentMeta | null;
  stored: StoredDocument;
  versions: VersionsState;
}

// The title a copy takes: the source's title with the UI language's "(copy)"
// suffix, or null when the source is untitled (the preview speaks for it).
export const copyTitleOf = (
  sourceTitle: string | null | undefined,
  suffix: string,
): string | null => {
  const trimmed = (sourceTitle ?? "").trim();
  if (trimmed === "") return null;
  return `${trimmed} ${suffix}`;
};

export interface CreateCopyOptions {
  // generated and claimed by the caller, so a recovery sweep cannot replay the
  // copy's journal while it is being written
  id: string;
  text: string;
  doc: JSONContent;
  title: string | null;
  starred?: boolean;
}

export const emptyIndex = (): DocumentsIndex => ({
  version: 1,
  documents: [],
  lastBackupAt: null,
});

export const previewOf = (text: string): string => {
  const collapsed = text.replace(/\s+/g, " ").trim();
  // count code points, not UTF-16 units, so astral text is not truncated (or
  // given a false ellipsis) just because each letter is two units long
  const characters = Array.from(collapsed);
  if (characters.length <= PREVIEW_LENGTH) return collapsed;
  return `${characters.slice(0, PREVIEW_LENGTH - 1).join("")}…`;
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
    notifyIndexChanged();
    return true;
  } catch {
    return false;
  }
};

export const readDocument = (
  backend: ContentBackend,
  id: string,
  schema: Schema,
): Promise<StoredDocument | null> => readStoredDocument(backend, schema, id);

// The text alone, without the schema: the library's Read action and the
// backup need it, but they never render the TipTap JSON.
export const readDocumentText = async (
  backend: ContentBackend,
  id: string,
): Promise<string | null> => {
  const raw = await backend.readDoc(id);
  return raw === null ? null : (parseStoredDocument(raw)?.text ?? null);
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
  read: (id: string, schema: Schema) => Promise<StoredDocument | null>;
  readText: (id: string) => Promise<string | null>;
  meta: (id: string) => DocumentMeta | null;
  listModels: () => Promise<DocumentModel[]>;
  // the full text of every indexed document, for the library's search; the
  // index's preview is only 120 characters
  search: (query: string) => Promise<Set<string>>;
  // the title only applies to an indexed document
  create: (options: { text: string; index: boolean; title?: string }) => Promise<string | null>;
  // A new document holding an existing reading and its editor JSON,
  // indexed with the given title: the tab that loses a save race forks here.
  createCopy: (options: CreateCopyOptions) => Promise<{ id: string; revision: string } | null>;
  // false only when the index could not be written: the text is stored, but
  // the library cannot list it
  updateFromEditor: (id: string, facts: { text: string; isPalindrome: boolean }) => boolean;
  // a reading that arrives from outside the editor: the palindrome verdict is
  // derived from the text here instead of trusted from the caller
  recordReading: (id: string, text: string) => boolean;
  updateVersionMeta: (id: string, counts: { count: number; bytes: number }) => void;
  rename: (id: string, title: string, fallbackText?: string) => DocumentMeta | null;
  setStarred: (id: string, starred: boolean) => Promise<boolean>;
  markBackedUp: (at: string) => boolean;
  // unindex removes the document from the library but leaves its content and
  // timeline in the backend (the trash); remove is both, with a snapshot the
  // inline undo can restore
  unindex: (id: string) => Promise<DocumentSnapshot | null>;
  remove: (id: string) => Promise<DocumentSnapshot | null>;
  purge: (id: string) => Promise<boolean>;
  // put an unindexed document back without rewriting its content
  readmit: (id: string, meta: DocumentMeta) => boolean;
  restore: (snapshot: DocumentSnapshot) => Promise<boolean>;
  importAll: (models: readonly DocumentModel[], at: string) => Promise<boolean>;
  reset: () => boolean;
  clear: () => Promise<boolean>;
}

// The sink a recovery needs: a recovered reading joins the library under its
// own id, recorded the same way an editor save is. It lives here so the four
// recovery call sites cannot each derive the palindrome verdict differently.
export type RecoverySink = (id: string, stored: StoredDocument) => void;

export const recoverySinkFor =
  (documents: DocumentsStore): RecoverySink =>
  (id, stored) =>
    documents.recordReading(id, stored.text);

export const documentsFor = (
  storage: StorageLike | null,
  backend: ContentBackend = localBackend(storage),
): DocumentsStore => {
  const readText = (id: string) => readDocumentText(backend, id);
  const commit = (writes: Record<string, string | null>): boolean => {
    if (!storage) return false;
    const ok = applyStorageWrites(storage, writes);
    if (ok) notifyIndexChanged();
    return ok;
  };
  // Nothing is ever dropped to make room: a document leaves the library only
  // when the writer deletes it.
  const commitIndex = (
    index: DocumentsIndex,
    writes: Record<string, string | null> = {},
  ): boolean => commit({ ...writes, [DOCS_INDEX_KEY]: JSON.stringify(index) });
  const meta = (id: string) =>
    readIndex(storage).index.documents.find((entry) => entry.id === id) ?? null;

  const ensureMeta = async (id: string, at: string): Promise<DocumentMeta | null> => {
    const existing = meta(id);
    if (existing) return existing;
    const text = await readText(id);
    if (text === null) return null;
    const versions = (await readVersions(backend, id)).state;
    return metaFor({ id, text, at, starred: false, versions });
  };

  const updateFromEditor = (
    id: string,
    { text, isPalindrome }: { text: string; isPalindrome: boolean },
  ): boolean => {
    if (!storage) return true;
    const at = new Date().toISOString();
    const { index, corrupt } = readIndex(storage);
    if (corrupt) return true;
    const existing = index.documents.find((entry) => entry.id === id);
    // an untouched pending document (the sample, a blank New) does not join
    // the library until it has letters
    if (!existing && letterCountOf(text) === 0) return true;
    const base = existing ?? metaFor({ id, text, at, starred: false, versions: emptyVersions() });
    const next: DocumentMeta = {
      ...base,
      preview: previewOf(text),
      isPalindrome,
      letterCount: letterCountOf(text),
      textLength: text.length,
      updatedAt: at,
      // the version timeline updates this through updateVersionMeta; keeping
      // the existing counts here avoids an async read on every save
      versionCount: existing?.versionCount ?? 0,
      versionBytes: existing?.versionBytes ?? 0,
    };
    return commitIndex({
      ...index,
      documents: upsertMeta(index.documents, next),
    });
  };

  const recordReading = (id: string, text: string): boolean =>
    updateFromEditor(id, { text, isPalindrome: readsBothWays(text) });

  // Removing a document from the library without touching its content: the
  // durable trash keeps the text and timeline, and the inline undo keeps the
  // snapshot.
  const unindex = async (id: string): Promise<DocumentSnapshot | null> => {
    if (!storage) return null;
    const raw = await backend.readDoc(id);
    const parsedStored = raw === null ? null : parseStoredDocument(raw);
    const versions = (await readVersions(backend, id)).state;
    const existing = meta(id);
    if (!parsedStored && !existing) return null;
    const { index, corrupt } = readIndex(storage);
    // A tombstone revision makes an interrupted save's journal stale: the
    // journal's base/next can no longer match the record, so recovery cannot
    // re-index a document the user deleted.
    const tombstone = parsedStored
      ? await (async () => {
          const revision = localId();
          const result = await backend.writeDoc(
            id,
            JSON.stringify({ ...parsedStored, revision }),
            parsedStored.revision,
          );
          return result === "ok" ? revision : null;
        })()
      : localId();
    if (parsedStored && tombstone === null) return null;
    if (!corrupt) {
      const removed = commit({
        [DOCS_INDEX_KEY]: JSON.stringify({
          ...index,
          documents: index.documents.filter((entry) => entry.id !== id),
        }),
        [docRevisionKey(id)]: tombstone,
      });
      if (!removed) return null;
    }
    clearJournal(storage, id);
    const fallbackRevision = tombstone ?? localId();
    return {
      id,
      meta: existing,
      stored: parsedStored ?? {
        version: STORED_DOCUMENT_VERSION,
        revision: fallbackRevision,
        text: "",
        doc: textToDoc(""),
      },
      versions,
    };
  };

  return {
    index: () => readIndex(storage),
    read: (id, schema) => readDocument(backend, id, schema),
    readText,
    meta,
    async search(query) {
      const needle = normalizeText(query);
      if (needle === "") return new Set();
      const { index, corrupt } = readIndex(storage);
      if (corrupt) return new Set();
      const matches = await Promise.all(
        index.documents.map(async (entry) => {
          const text = await readText(entry.id);
          return text !== null && normalizeText(text).includes(needle) ? entry.id : null;
        }),
      );
      return new Set(matches.filter((id): id is string => id !== null));
    },
    async listModels() {
      const { index, corrupt } = readIndex(storage);
      if (corrupt) return [];
      const models = await Promise.all(
        index.documents.map(async (entry): Promise<DocumentModel | null> => {
          const text = await readText(entry.id);
          if (text === null) return null;
          const read = await readVersions(backend, entry.id);
          return {
            id: entry.id,
            title: entry.title,
            createdAt: entry.createdAt,
            updatedAt: entry.updatedAt,
            starred: entry.starred,
            text,
            versions: read.state.entries,
            versionsCorrupt: read.corrupt,
          };
        }),
      );
      return models.filter((model): model is DocumentModel => model !== null);
    },
    async create({ text, index: withIndex, title = null }) {
      const id = localId();
      if (!storage) return id;
      const stored: StoredDocument = {
        version: STORED_DOCUMENT_VERSION,
        revision: localId(),
        text,
        doc: textToDoc(text),
      };
      if ((await backend.writeDoc(id, JSON.stringify(stored))) !== "ok") return null;
      if (withIndex) {
        const current = readIndex(storage);
        if (!current.corrupt) {
          const at = new Date().toISOString();
          commitIndex({
            ...current.index,
            documents: upsertMeta(current.index.documents, {
              ...metaFor({ id, text, at, starred: false, versions: emptyVersions() }),
              title,
            }),
          });
        }
      }
      return id;
    },
    async createCopy({ id, text, doc, title, starred = false }) {
      if (!storage) return { id, revision: localId() };
      // write through the journaled seam (base null: the id is fresh), so a
      // crash mid-fork still recovers the copy's text on the next load
      const result = await writeStoredDocument({ storage, backend }, { id, text, doc, base: null });
      if (result.status !== "written") return null;
      const current = readIndex(storage);
      if (!current.corrupt) {
        const at = new Date().toISOString();
        const trimmed = title === null ? "" : title.trim();
        const meta: DocumentMeta = {
          ...metaFor({ id, text, at, starred, versions: emptyVersions() }),
          title: trimmed === "" ? null : trimmed,
        };
        commitIndex({
          ...current.index,
          documents: upsertMeta(current.index.documents, meta),
        });
      }
      return { id, revision: result.stored.revision };
    },
    updateFromEditor,
    recordReading,
    updateVersionMeta(id, { count, bytes }) {
      if (!storage) return;
      const { index, corrupt } = readIndex(storage);
      if (corrupt) return;
      const existing = index.documents.find((entry) => entry.id === id);
      if (!existing) return;
      commitIndex({
        ...index,
        documents: upsertMeta(index.documents, {
          ...existing,
          versionCount: count,
          versionBytes: bytes,
        }),
      });
    },
    rename(id, rawTitle, fallbackText = "") {
      if (!storage) return null;
      const at = new Date().toISOString();
      const { index, corrupt } = readIndex(storage);
      if (corrupt) return null;
      // A pending document has no index entry yet. The title write must not
      // wait on IndexedDB: a reload right after the blur would lose it. Index
      // it with the known text (empty when the page has not saved yet); the
      // next save fills in the preview.
      const existing =
        index.documents.find((entry) => entry.id === id) ??
        metaFor({
          id,
          text: fallbackText,
          at,
          starred: false,
          versions: emptyVersions(),
        });
      const trimmed = rawTitle.trim();
      const next: DocumentMeta = {
        ...existing,
        title: trimmed === "" ? null : trimmed,
        updatedAt: at,
      };
      commitIndex({
        ...index,
        documents: upsertMeta(index.documents, next),
      });
      return next;
    },
    async setStarred(id, starred) {
      if (!storage) return false;
      const at = new Date().toISOString();
      const { index, corrupt } = readIndex(storage);
      if (corrupt) return false;
      const existing =
        index.documents.find((entry) => entry.id === id) ?? (await ensureMeta(id, at));
      if (!existing) return false;
      if (existing.starred === starred) return true;
      return commitIndex({
        ...index,
        documents: upsertMeta(index.documents, { ...existing, starred }),
      });
    },
    markBackedUp(at) {
      if (!storage) return false;
      const { index, corrupt } = readIndex(storage);
      if (corrupt) return false;
      return writeIndex(storage, { ...index, lastBackupAt: at });
    },
    async remove(id) {
      const snapshot = await unindex(id);
      if (!snapshot) return null;
      await backend.writeBatch([{ id, doc: null, versions: null }]);
      return snapshot;
    },
    unindex,
    async purge(id) {
      clearJournal(storage, id);
      return backend.writeBatch([{ id, doc: null, versions: null }]);
    },
    readmit(id, nextMeta) {
      if (!storage) return false;
      const { index, corrupt } = readIndex(storage);
      if (corrupt) return false;
      // the restored content is a new revision for any other open tab
      return commitIndex(
        {
          ...index,
          documents: upsertMeta(index.documents, { ...nextMeta, id }),
        },
        { [docRevisionKey(id)]: localId() },
      );
    },
    async restore(snapshot) {
      if (!storage) return false;
      const { index, corrupt } = readIndex(storage);
      if (corrupt) return false;
      const documents = snapshot.meta
        ? upsertMeta(index.documents, snapshot.meta)
        : index.documents;
      const contentOk = await backend.writeBatch([
        {
          id: snapshot.id,
          doc: JSON.stringify(snapshot.stored),
          versions: JSON.stringify(snapshot.versions),
        },
      ]);
      if (!contentOk) return false;
      // the restored content is a new revision for any other open tab
      return commitIndex({ ...index, documents }, { [docRevisionKey(snapshot.id)]: localId() });
    },
    async importAll(models, at) {
      if (!storage) return false;
      const current = readIndex(storage);
      if (current.corrupt) return false;
      const writes: ContentWrite[] = [];
      let documents = current.index.documents;
      for (const model of models) {
        const stored: StoredDocument = {
          version: STORED_DOCUMENT_VERSION,
          revision: localId(),
          text: model.text,
          doc: textToDoc(model.text),
        };
        const versions: VersionsState = { version: 1, entries: model.versions };
        writes.push({
          id: model.id,
          doc: JSON.stringify(stored),
          versions: JSON.stringify(versions),
        });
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
      const contentOk = await backend.writeBatch(writes);
      if (!contentOk) return false;
      // imported content is a new revision for every imported document
      return commitIndex(
        { ...current.index, documents },
        Object.fromEntries(models.map((model) => [docRevisionKey(model.id), localId()])),
      );
    },
    reset() {
      if (!storage) return false;
      return writeIndex(storage, emptyIndex());
    },
    async clear() {
      if (!storage) return false;
      const writes: Record<string, string | null> = { [DOCS_INDEX_KEY]: null, [TRASH_KEY]: null };
      for (const key of storageKeys(storage)) {
        if (
          key.startsWith("palindromaker:docrev:") ||
          key.startsWith(JOURNAL_PREFIX) ||
          key.startsWith(LEGACY_CONFLICT_PREFIX)
        ) {
          writes[key] = null;
        }
      }
      // drop the index first: if the content clear then fails, the documents
      // are orphaned rather than listed without content
      if (!commit(writes)) return false;
      return backend.clear();
    },
  };
};
