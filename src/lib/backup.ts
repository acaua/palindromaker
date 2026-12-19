import { MAX_DOCUMENTS } from "@/lib/documents";
import type { DocumentModel } from "@/lib/documents";
import { asRecord, asString } from "@/lib/json";
import { letterKeyOf } from "@/lib/letters";
import { localId } from "@/lib/local-id";
import { mergeVersions, parseVersion } from "@/lib/versions";
import type { Version } from "@/lib/versions";

// The backup file: every document with its current text and timeline. JSON is
// the round-trip format; a backup only helps if it leaves the browser, so the
// library makes download and clipboard copy prominent.

export const BACKUP_FORMAT = "palindromaker-documents";
export const BACKUP_VERSION = 1;
// The import guard must cover the app's own library: 500 documents with a
// 200k timeline each is ~100M of text before JSON overhead. Copying a backup
// is separate: the clipboard is only comfortable with a few megabytes.
export const MAX_BACKUP_CHARS = 150_000_000;
export const MAX_BACKUP_DOCUMENTS = 2_000;
export const MAX_COPY_BACKUP_CHARS = 5_000_000;

// A cheap render-time estimate from the index metadata (no document reads);
// used to disable Copy before the clipboard would choke.
export const estimateBackupChars = (
  documents: readonly { textLength: number; versionBytes: number }[],
): number =>
  documents.reduce((total, meta) => total + meta.textLength + meta.versionBytes + 400, 0);

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  exportedAt: string;
  documents: DocumentModel[];
}

export const buildBackup = ({
  documents,
  at,
}: {
  documents: readonly DocumentModel[];
  at: string;
}): BackupFile => ({
  format: BACKUP_FORMAT,
  version: BACKUP_VERSION,
  exportedAt: at,
  documents: [...documents],
});

export const serializeBackup = (file: BackupFile): string => JSON.stringify(file);

export type BackupParseResult =
  | { ok: true; value: DocumentModel[] }
  | { ok: false; reason: "tooLarge" | "format" | "version" | "invalid" };

const isDate = (value: unknown): value is string =>
  typeof value === "string" && !Number.isNaN(Date.parse(value));

const parseDocument = (value: unknown): DocumentModel | null => {
  const doc = asRecord(value);
  if (!doc) return null;
  const id = asString(doc.id);
  const createdAt = asString(doc.createdAt);
  const updatedAt = asString(doc.updatedAt);
  const text = asString(doc.text);
  const title = doc.title === null || doc.title === undefined ? null : asString(doc.title);
  if (!id || !isDate(createdAt) || !isDate(updatedAt)) return null;
  if (text === undefined) return null;
  if (title === undefined) return null;
  const versions: Version[] = [];
  if (Array.isArray(doc.versions)) {
    for (const entry of doc.versions) {
      const parsed = parseVersion(entry);
      if (parsed) versions.push(parsed);
    }
  }
  return {
    id,
    title: title === "" ? null : title,
    createdAt,
    updatedAt,
    starred: doc.starred === true,
    text,
    versions,
  };
};

export const parseBackup = (text: string): BackupParseResult => {
  if (text.length > MAX_BACKUP_CHARS) return { ok: false, reason: "tooLarge" };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, reason: "invalid" };
  }
  const file = asRecord(parsed);
  if (!file) return { ok: false, reason: "invalid" };
  if (file.format !== BACKUP_FORMAT) return { ok: false, reason: "format" };
  if (file.version !== BACKUP_VERSION) return { ok: false, reason: "version" };
  if (!Array.isArray(file.documents)) return { ok: false, reason: "invalid" };
  if (file.documents.length > MAX_BACKUP_DOCUMENTS) return { ok: false, reason: "invalid" };

  const documents: DocumentModel[] = [];
  const seen = new Set<string>();
  for (const entry of file.documents) {
    const doc = parseDocument(entry);
    if (!doc) continue;
    const key = letterKeyOf(doc.text) || doc.text.trim();
    if (key !== "" && seen.has(key)) continue;
    if (key !== "") seen.add(key);
    documents.push(doc);
  }
  return { ok: true, value: documents };
};

export interface BackupMerge {
  documents: DocumentModel[];
  added: number;
  updated: number;
  skipped: number;
}

const preferredTitle = (
  current: string | null,
  imported: string | null,
  importedIsNewer: boolean,
): string | null => {
  if (current === null && imported === null) return null;
  if (current === null) return imported;
  if (imported === null) return current;
  return importedIsNewer ? imported : current;
};

// Whether merging changed anything in a version list. Length alone misses
// an imported copy that upgrades an existing version with a pin or a
// palindromic flag while keeping the same entries.
const versionsChanged = (before: readonly Version[], after: readonly Version[]): boolean =>
  before.length !== after.length ||
  before.some((entry, index) => {
    const next = after[index];
    return (
      next === undefined ||
      next.id !== entry.id ||
      next.at !== entry.at ||
      next.text !== entry.text ||
      next.kind !== entry.kind ||
      (next.pinned === true) !== (entry.pinned === true) ||
      (next.palindromic === true) !== (entry.palindromic === true)
    );
  });

// Merge a parsed backup into the current library. Documents pair by their
// normalized current text; the newer updatedAt wins the text, a star on
// either side survives, a custom title is never replaced by a derived one,
// and versions merge by timestamp + text.
export const mergeDocuments = (
  current: readonly DocumentModel[],
  imported: readonly DocumentModel[],
): BackupMerge => {
  const usedIds = new Set(current.map((doc) => doc.id));
  const byKey = new Map<string, DocumentModel>();
  const order: string[] = [];
  for (const doc of current) {
    const key = letterKeyOf(doc.text) || doc.text.trim() || doc.id;
    if (!byKey.has(key)) order.push(key);
    byKey.set(key, doc);
  }

  let added = 0;
  let updated = 0;
  let skipped = 0;

  for (const doc of imported) {
    const key = letterKeyOf(doc.text) || doc.text.trim();
    if (key === "") {
      skipped += 1;
      continue;
    }
    const existing = byKey.get(key);
    if (!existing) {
      const id = usedIds.has(doc.id) ? localId() : doc.id;
      usedIds.add(id);
      byKey.set(key, { ...doc, id });
      order.push(key);
      added += 1;
      continue;
    }
    const importedIsNewer = Date.parse(doc.updatedAt) > Date.parse(existing.updatedAt);
    const versions = mergeVersions(
      { version: 1, entries: existing.versions },
      doc.versions,
    ).entries;
    const next: DocumentModel = {
      ...existing,
      text: importedIsNewer ? doc.text : existing.text,
      title: preferredTitle(existing.title, doc.title, importedIsNewer),
      createdAt:
        Date.parse(doc.createdAt) < Date.parse(existing.createdAt)
          ? doc.createdAt
          : existing.createdAt,
      updatedAt: importedIsNewer ? doc.updatedAt : existing.updatedAt,
      starred: existing.starred || doc.starred,
      versions,
    };
    const changed =
      next.title !== existing.title ||
      next.createdAt !== existing.createdAt ||
      next.updatedAt !== existing.updatedAt ||
      next.starred !== existing.starred ||
      versionsChanged(existing.versions, versions);
    if (changed) {
      byKey.set(key, next);
      updated += 1;
    } else {
      skipped += 1;
    }
  }

  return {
    documents: order.map((key) => byKey.get(key)!),
    added,
    updated,
    skipped,
  };
};

export const pruneModels = (documents: DocumentModel[]): DocumentModel[] => {
  const kept = [...documents];
  while (kept.length > MAX_DOCUMENTS) {
    const candidates = kept.filter((doc) => !doc.starred);
    if (candidates.length === 0) break;
    const oldest = candidates.reduce((left, right) =>
      Date.parse(left.updatedAt) < Date.parse(right.updatedAt) ? left : right,
    );
    kept.splice(kept.indexOf(oldest), 1);
  }
  return kept;
};

// The library's gentle reminder that the only durable copy is getting stale.
// "never" is already shown by the ordinary last-backup line; a nudge needs a
// previous backup and either age or a meaningful amount of new writing.
export const BACKUP_NUDGE_DAYS = 30;
export const BACKUP_NUDGE_CHANGED_DOCUMENTS = 10;

export type BackupNudge = "stale" | "grown" | null;

export const backupNudge = ({
  lastBackupAt,
  now = Date.now(),
  documents,
}: {
  lastBackupAt: string | null;
  now?: number;
  documents: readonly { updatedAt: string }[];
}): BackupNudge => {
  if (!lastBackupAt) return null;
  const backedUp = Date.parse(lastBackupAt);
  if (Number.isNaN(backedUp)) return null;
  if (now - backedUp >= BACKUP_NUDGE_DAYS * 86_400_000) return "stale";
  const changed = documents.filter((meta) => Date.parse(meta.updatedAt) > backedUp).length;
  return changed >= BACKUP_NUDGE_CHANGED_DOCUMENTS ? "grown" : null;
};
