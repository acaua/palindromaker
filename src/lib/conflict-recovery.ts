import type { JSONContent } from "@tiptap/core";

import { conflictKey } from "@/lib/content-keys";
import { schema } from "@/lib/editor-schema";
import { asRecord, asString } from "@/lib/json";
import { readJson } from "@/lib/storage";
import type { StorageLike } from "@/lib/storage";

// A conflicted tab stops saving, so its text exists only in memory. This key
// keeps a copy on every save attempt and again when the page hides, and the
// editor offers it back on the next open. It is a recovery copy, not a second
// document: it is cleared as soon as the conflict is resolved.
export const CONFLICT_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export { conflictKey };

export interface ConflictCopy {
  version: 1;
  at: string;
  text: string;
  doc: JSONContent;
}

const isRenderableDoc = (value: unknown): value is JSONContent => {
  try {
    schema.nodeFromJSON(value).check();
    return true;
  } catch {
    return false;
  }
};

export const writeConflictCopy = (
  storage: StorageLike | null,
  id: string,
  { text, doc }: { text: string; doc: JSONContent },
  at: string = new Date().toISOString(),
): void => {
  if (!storage || text.trim() === "") return;
  try {
    const copy: ConflictCopy = { version: 1, at, text, doc };
    storage.setItem(conflictKey(id), JSON.stringify(copy));
  } catch {
    // a blocked or full store must not break the editor; the conflict notice
    // still tells the user what happened
  }
};

export const readConflictCopy = (
  storage: StorageLike | null,
  id: string,
  now: number = Date.now(),
): ConflictCopy | null => {
  const entry = asRecord(readJson(storage, conflictKey(id)));
  if (!entry || entry.version !== 1) return null;
  const at = asString(entry.at);
  const text = asString(entry.text);
  if (!at || !text || text.trim() === "") return null;
  const time = Date.parse(at);
  if (Number.isNaN(time) || now - time > CONFLICT_TTL_MS) return null;
  if (!isRenderableDoc(entry.doc)) return null;

  return { version: 1, at, text, doc: entry.doc };
};

export const clearConflictCopy = (storage: StorageLike | null, id: string): void => {
  if (!storage) return;
  try {
    storage.removeItem(conflictKey(id));
  } catch {
    // best effort: a stale key is ignored by the TTL
  }
};
