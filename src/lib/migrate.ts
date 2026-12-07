import type { Schema } from "@tiptap/pm/model";

import { docTextFromJson, documentsFor, readIndex } from "@/lib/documents";
import { asRecord, asString } from "@/lib/json";
import { letterKeyOf } from "@/lib/letters";
import { readJson } from "@/lib/storage";
import type { StorageLike } from "@/lib/storage";
import { versionsFor } from "@/lib/versions";

// One-time migration into the document model. The live app has a single
// document under the legacy key; the unshipped snapshot archive may also have
// shelf items. The legacy keys are left untouched (a rollback path) and the
// presence of the index marks the migration as done.

export const LEGACY_DOC_KEY = "palindromaker:doc:v1";
export const LEGACY_ARCHIVE_KEY = "palindromaker:archive:v1";

export interface MigrationResult {
  migrated: boolean;
  firstDocId: string | null;
}

export const migrateStorage = (storage: StorageLike | null, schema: Schema): MigrationResult => {
  if (!storage) return { migrated: false, firstDocId: null };
  const current = readIndex(storage);
  if (current.raw !== null) {
    return { migrated: false, firstDocId: current.index.documents[0]?.id ?? null };
  }

  const documents = documentsFor(storage);
  const versions = versionsFor(storage);
  const seen = new Set<string>();
  let firstDocId: string | null = null;

  const add = (text: string, starred: boolean, at: string, versioned: boolean): string | null => {
    if (text.trim() === "") return null;
    const key = letterKeyOf(text) || text.trim();
    if (seen.has(key)) return null;
    seen.add(key);
    const id = documents.create({ text, index: true });
    if (starred) documents.setStarred(id, true);
    if (versioned) {
      const result = versions.append(id, { text, at, kind: "auto" });
      if (result.appended) {
        documents.updateVersionMeta(id, { count: result.count, bytes: result.bytes });
      }
    }
    return id;
  };

  // the live single document: the user's own text, starred so it survives
  const legacy = readJson(storage, LEGACY_DOC_KEY);
  const legacyText = legacy === undefined ? null : docTextFromJson(schema, legacy);
  if (legacyText !== null) {
    firstDocId = add(legacyText, true, new Date().toISOString(), false);
  }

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
      const id = add(text, record?.starred === true, at, true);
      if (!firstDocId && id) firstDocId = id;
    }
  }

  // mark the migration done even when there was nothing to migrate
  if (firstDocId === null) documents.reset();
  return { migrated: true, firstDocId };
};
