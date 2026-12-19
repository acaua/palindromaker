import type { JSONContent } from "@tiptap/core";
import type { Schema } from "@tiptap/pm/model";

import type { ContentBackend } from "@/lib/content-backend";
import { asRecord, asString } from "@/lib/json";

// One document's stored record. The revision is part of the record, not only
// a localStorage side key, so a save can compare-and-write it in the same
// IndexedDB transaction and two tabs cannot both claim the same base.
export const STORED_DOCUMENT_VERSION = 2;

export interface StoredDocument {
  version: typeof STORED_DOCUMENT_VERSION;
  revision: string;
  text: string;
  doc: JSONContent;
}

export const isStoredDocument = (value: unknown): value is StoredDocument => {
  const stored = asRecord(value);
  if (!stored || stored.version !== STORED_DOCUMENT_VERSION) return false;
  if (typeof stored.text !== "string") return false;
  if (typeof stored.revision !== "string" || stored.revision === "") return false;
  const doc = asRecord(stored.doc);
  return !!doc && doc.type === "doc" && Array.isArray(doc.content);
};

export const parseStoredDocument = (raw: string): StoredDocument | null => {
  try {
    const parsed: unknown = JSON.parse(raw);
    return isStoredDocument(parsed) ? parsed : null;
  } catch {
    return null;
  }
};

// The record revision without requiring a schema; used by the CAS backend and
// journal recovery, which must not re-parse TipTap content.
export const revisionOfRaw = (raw: string | null): string | null => {
  if (raw === null) return null;
  try {
    const parsed = asRecord(JSON.parse(raw));
    return asString(parsed?.revision) ?? null;
  } catch {
    return null;
  }
};

// The raw record without parsing or schema validation. Used by the not-found
// state to offer a schema-invalid document's bytes for download; the caller
// must never write this value back.
export const readRawDocument = async (
  backend: ContentBackend,
  id: string,
): Promise<string | null> => backend.readDoc(id);

export const readStoredDocument = async (
  backend: ContentBackend,
  schema: Schema,
  id: string,
): Promise<StoredDocument | null> => {
  const raw = await backend.readDoc(id);
  if (raw === null) return null;
  const parsed = parseStoredDocument(raw);
  if (!parsed) return null;
  try {
    // parseable JSON that the schema cannot represent would crash render
    schema.nodeFromJSON(parsed.doc).check();
  } catch {
    return null;
  }
  return parsed;
};
