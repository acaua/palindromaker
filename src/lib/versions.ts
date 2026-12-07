import { asRecord, asString } from "@/lib/json";
import { letterCountOf } from "@/lib/letters";
import { localId } from "@/lib/local-id";
import { readRaw } from "@/lib/storage";
import type { StorageLike } from "@/lib/storage";

// One document's timeline. Versions are full-text snapshots of the reading,
// not diffs: simple, restorable and bounded by a small cap.

export const versionsKey = (id: string): string => `palindromaker:versions:${id}:v1`;
// The storage cap for a version. Sharing and the reader stop at the smaller
// MAX_SHARE_TEXT; a document itself is not truncated.
export const MAX_DOCUMENT_TEXT = 20_000;
export const MAX_VERSIONS = 30;
export const MAX_VERSION_BYTES = 20_000;
export const MIN_VERSION_LETTERS = 3;

export type VersionKind = "auto" | "manual" | "share";

export interface Version {
  id: string;
  text: string;
  at: string;
  kind: VersionKind;
}

export interface VersionsState {
  version: 1;
  entries: Version[];
}

export const emptyVersions = (): VersionsState => ({ version: 1, entries: [] });

const KINDS: readonly VersionKind[] = ["auto", "manual", "share"];
const isDate = (value: unknown): value is string =>
  typeof value === "string" && !Number.isNaN(Date.parse(value));

export const parseVersion = (value: unknown): Version | null => {
  const entry = asRecord(value);
  if (!entry) return null;
  const id = asString(entry.id);
  const text = asString(entry.text);
  const at = asString(entry.at);
  const kind = asString(entry.kind);
  if (!id || !text || text.trim() === "" || text.length > MAX_DOCUMENT_TEXT) return null;
  if (!isDate(at)) return null;
  if (!KINDS.includes((kind ?? "auto") as VersionKind)) return null;
  return { id, text, at, kind: (kind ?? "auto") as VersionKind };
};

export const versionsBytes = (state: VersionsState): number =>
  state.entries.reduce((total, entry) => total + entry.text.length, 0);

const prune = (entries: Version[]): Version[] => {
  const kept = [...entries];
  while (
    kept.length > MAX_VERSIONS ||
    kept.reduce((total, entry) => total + entry.text.length, 0) > MAX_VERSION_BYTES
  ) {
    kept.shift();
  }
  return kept;
};

export const parseVersions = (value: unknown): VersionsState | null => {
  const state = asRecord(value);
  if (!state || state.version !== 1 || !Array.isArray(state.entries)) return null;
  const entries: Version[] = [];
  for (const raw of state.entries) {
    const parsed = parseVersion(raw);
    if (parsed) entries.push(parsed);
  }
  return { version: 1, entries: prune(entries) };
};

export interface VersionsRead {
  state: VersionsState;
  corrupt: boolean;
  raw: string | null;
}

export const readVersions = (storage: StorageLike | null, id: string): VersionsRead => {
  const raw = readRaw(storage, versionsKey(id));
  if (raw === null) return { state: emptyVersions(), corrupt: false, raw: null };
  try {
    const state = parseVersions(JSON.parse(raw));
    return state ? { state, corrupt: false, raw } : { state: emptyVersions(), corrupt: true, raw };
  } catch {
    return { state: emptyVersions(), corrupt: true, raw };
  }
};

export const writeVersions = (
  storage: StorageLike | null,
  id: string,
  state: VersionsState,
): boolean => {
  if (!storage) return false;
  try {
    storage.setItem(versionsKey(id), JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
};

export const appendVersion = (
  state: VersionsState,
  { text, at, kind }: { text: string; at: string; kind: VersionKind },
): { state: VersionsState; appended: boolean } => {
  if (text.trim() === "" || text.length > MAX_DOCUMENT_TEXT) {
    return { state, appended: false };
  }
  if (letterCountOf(text) < MIN_VERSION_LETTERS) return { state, appended: false };
  const last = state.entries[state.entries.length - 1];
  if (last && last.text === text) return { state, appended: false };
  const entry: Version = { id: localId(), text, at, kind };
  return { state: { version: 1, entries: prune([...state.entries, entry]) }, appended: true };
};

export const mergeVersions = (
  current: VersionsState,
  imported: readonly Version[],
): VersionsState => {
  const seen = new Set(current.entries.map((entry) => `${entry.at}|${entry.text}`));
  const added: Version[] = [];
  for (const entry of imported) {
    const key = `${entry.at}|${entry.text}`;
    if (seen.has(key)) continue;
    seen.add(key);
    added.push(entry);
  }
  const entries = [...current.entries, ...added].sort((left, right) => {
    const time = Date.parse(left.at) - Date.parse(right.at);
    if (time !== 0) return time;
    return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
  });
  return { version: 1, entries: prune(entries) };
};

export interface VersionsStore {
  read: (id: string) => VersionsRead;
  append: (
    id: string,
    entry: { text: string; at?: string; kind: VersionKind },
  ) => { appended: boolean; count: number; bytes: number };
  replace: (id: string, state: VersionsState) => boolean;
  clear: (id: string) => boolean;
}

export const versionsFor = (storage: StorageLike | null): VersionsStore => ({
  read: (id) => readVersions(storage, id),
  append(id, { text, at = new Date().toISOString(), kind }) {
    if (!storage) return { appended: false, count: 0, bytes: 0 };
    const { state, corrupt } = readVersions(storage, id);
    if (corrupt) return { appended: false, count: 0, bytes: 0 };
    const next = appendVersion(state, { text, at, kind });
    if (!next.appended) {
      return { appended: false, count: state.entries.length, bytes: versionsBytes(state) };
    }
    // a failed write (quota) must not look like a captured version: the
    // caller would move the index counts and show the hint for nothing
    if (!writeVersions(storage, id, next.state)) {
      return { appended: false, count: state.entries.length, bytes: versionsBytes(state) };
    }
    return {
      appended: true,
      count: next.state.entries.length,
      bytes: versionsBytes(next.state),
    };
  },
  replace(id, state) {
    const parsed = parseVersions(state);
    return parsed ? writeVersions(storage, id, parsed) : false;
  },
  clear(id) {
    return writeVersions(storage, id, emptyVersions());
  },
});
