import type { Schema } from "@tiptap/pm/model";

import { localBackend } from "@/lib/content-backend";
import type { ContentBackend } from "@/lib/content-backend";
import { docTextFromJson, documentsFor, readIndex } from "@/lib/documents";
import type { DocumentModel } from "@/lib/documents";
import { asRecord, asString } from "@/lib/json";
import { letterKeyOf } from "@/lib/letters";
import { localId } from "@/lib/local-id";
import { readJson } from "@/lib/storage";
import type { StorageLike } from "@/lib/storage";

// One-time migration into the document model. The live app has a single
// document under the legacy key; the unshipped snapshot archive may also have
// shelf items. The legacy keys are left untouched (a rollback path) and the
// presence of the index marks the migration as done.
//
// The content is written with one importAll batch, so a failed write leaves no
// index behind and the migration retries on the next load. A concurrent caller
// (Home and /saved, or StrictMode's double effect) shares the in-flight run
// instead of creating a second copy of the same document.

export const LEGACY_DOC_KEY = "palindromaker:doc:v1";
export const LEGACY_ARCHIVE_KEY = "palindromaker:archive:v1";

export interface MigrationResult {
  migrated: boolean;
  firstDocId: string | null;
}

const EMPTY: MigrationResult = { migrated: false, firstDocId: null };

const doMigrate = async (
  storage: StorageLike,
  schema: Schema,
  backend: ContentBackend,
): Promise<MigrationResult> => {
  const current = readIndex(storage);
  if (current.raw !== null) {
    return { migrated: false, firstDocId: current.index.documents[0]?.id ?? null };
  }

  try {
    const documents = documentsFor(storage, backend);
    const models: DocumentModel[] = [];
    const seen = new Set<string>();

    const add = (text: string, starred: boolean, at: string, versioned: boolean): void => {
      if (text.trim() === "") return;
      const key = letterKeyOf(text) || text.trim();
      if (seen.has(key)) return;
      seen.add(key);
      models.push({
        id: localId(),
        title: null,
        createdAt: at,
        updatedAt: at,
        starred,
        text,
        versions: versioned ? [{ id: localId(), text, at, kind: "auto" }] : [],
      });
    };

    // the live single document: the user's own text, starred so it survives
    const legacy = readJson(storage, LEGACY_DOC_KEY);
    const legacyText = legacy === undefined ? null : docTextFromJson(schema, legacy);
    if (legacyText !== null) add(legacyText, true, new Date().toISOString(), false);

    // the unshipped snapshot shelf, if this browser was used to test it
    const archive = readJson(storage, LEGACY_ARCHIVE_KEY);
    const items = asRecord(archive)?.items;
    if (Array.isArray(items)) {
      for (const item of items) {
        const record = asRecord(item);
        const text = asString(record?.text);
        if (!text) continue;
        const updatedAt = asString(record?.updatedAt);
        const at =
          updatedAt && !Number.isNaN(Date.parse(updatedAt)) ? updatedAt : new Date().toISOString();
        add(text, record?.starred === true, at, true);
      }
    }

    // nothing to migrate: the empty index is the one-time marker
    if (models.length === 0) {
      documents.reset();
      return { migrated: true, firstDocId: null };
    }

    const written = await documents.importAll(models, new Date().toISOString());
    if (!written) return EMPTY;
    return { migrated: true, firstDocId: models[0]?.id ?? null };
  } catch {
    // a blocked or full backend: leave the index absent so the next load
    // retries instead of hiding the legacy document behind an empty index
    return EMPTY;
  }
};

const inFlight = new WeakMap<StorageLike, Promise<MigrationResult>>();

export const migrateStorage = (
  storage: StorageLike | null,
  schema: Schema,
  backend: ContentBackend = localBackend(storage),
): Promise<MigrationResult> => {
  if (!storage) return Promise.resolve(EMPTY);
  const running = inFlight.get(storage);
  if (running) return running;
  const promise = doMigrate(storage, schema, backend).finally(() => {
    if (inFlight.get(storage) === promise) inFlight.delete(storage);
  });
  inFlight.set(storage, promise);
  return promise;
};
