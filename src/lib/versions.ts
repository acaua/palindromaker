import type { ContentBackend } from "@/lib/content-backend";
import { versionsKey } from "@/lib/content-keys";
import { asRecord, asString } from "@/lib/json";
import { letterCountOf } from "@/lib/letters";
import { localId } from "@/lib/local-id";

// One document's timeline. Versions are full-text snapshots of the reading,
// not diffs: simple, restorable and bounded by a small cap.

export { versionsKey };
// The per-version text cap. Sharing and the reader stop at the much smaller
// MAX_SHARE_TEXT; a document itself is not truncated. IndexedDB gives the
// timeline room, so a long reading can now keep several versions instead of
// only the newest one.
export const MAX_VERSION_TEXT = 100_000;
export const MAX_VERSIONS = 30;
export const MAX_VERSION_BYTES = 200_000;
export const MIN_VERSION_LETTERS = 3;
// Consecutive automatic captures in one writing session replace the newest
// auto version instead of piling up one every five-second pause. A manual,
// share or boundary version ends the run.
export const AUTO_COALESCE_MS = 10 * 60 * 1000;

export type VersionKind = "auto" | "manual" | "share" | "boundary";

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

const KINDS: readonly VersionKind[] = ["auto", "manual", "share", "boundary"];
const isDate = (value: unknown): value is string =>
  typeof value === "string" && !Number.isNaN(Date.parse(value));

export const parseVersion = (value: unknown): Version | null => {
  const entry = asRecord(value);
  if (!entry) return null;
  const id = asString(entry.id);
  const text = asString(entry.text);
  const at = asString(entry.at);
  const kind = asString(entry.kind);
  if (!id || !text || text.trim() === "" || text.length > MAX_VERSION_TEXT) return null;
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

export const readVersions = async (backend: ContentBackend, id: string): Promise<VersionsRead> => {
  const raw = await backend.readVersions(id);
  if (raw === null) return { state: emptyVersions(), corrupt: false, raw: null };
  try {
    const state = parseVersions(JSON.parse(raw));
    return state ? { state, corrupt: false, raw } : { state: emptyVersions(), corrupt: true, raw };
  } catch {
    return { state: emptyVersions(), corrupt: true, raw };
  }
};

export const writeVersions = async (
  backend: ContentBackend,
  id: string,
  state: VersionsState,
): Promise<boolean> => backend.writeVersions(id, JSON.stringify(state));

export const appendVersion = (
  state: VersionsState,
  { text, at, kind }: { text: string; at: string; kind: VersionKind },
): { state: VersionsState; appended: boolean } => {
  if (text.trim() === "" || text.length > MAX_VERSION_TEXT) {
    return { state, appended: false };
  }
  if (letterCountOf(text) < MIN_VERSION_LETTERS) return { state, appended: false };
  const last = state.entries[state.entries.length - 1];
  if (last && last.text === text) return { state, appended: false };
  if (
    last &&
    kind === "auto" &&
    last.kind === "auto" &&
    Date.parse(at) - Date.parse(last.at) <= AUTO_COALESCE_MS
  ) {
    const entries = [...state.entries];
    entries[entries.length - 1] = { ...last, text, at };
    return { state: { version: 1, entries: prune(entries) }, appended: true };
  }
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

export interface VersionAppend {
  appended: boolean;
  count: number;
  bytes: number;
  // true only when the timeline read or write failed; a duplicate or too-short
  // reading is a normal skip and must not raise a storage warning
  failed?: boolean;
}

export interface VersionsStore {
  read: (id: string) => Promise<VersionsRead>;
  append: (
    id: string,
    entry: { text: string; at?: string; kind: VersionKind },
  ) => Promise<VersionAppend>;
  replace: (id: string, state: VersionsState) => Promise<boolean>;
  clear: (id: string) => Promise<boolean>;
}

export const versionsFor = (backend: ContentBackend): VersionsStore => {
  // Same-tab appends (the idle timer, Save version, the unmount flush) are
  // read-modify-write; serialize them per document so one cannot overwrite
  // another. Cross-tab appends remain best effort.
  const tails = new Map<string, Promise<void>>();
  const serialized = <T>(id: string, task: () => Promise<T>): Promise<T> => {
    const previous = tails.get(id) ?? Promise.resolve();
    const run = previous.then(task, task);
    const tail = run.then(
      () => undefined,
      () => undefined,
    );
    tails.set(id, tail);
    void tail.then(() => {
      if (tails.get(id) === tail) tails.delete(id);
    });
    return run;
  };

  return {
    read: (id) => readVersions(backend, id),
    append(id, { text, at = new Date().toISOString(), kind }) {
      return serialized(id, async () => {
        const { state, corrupt } = await readVersions(backend, id);
        if (corrupt) return { appended: false, count: 0, bytes: 0, failed: true };
        const next = appendVersion(state, { text, at, kind });
        if (!next.appended) {
          return { appended: false, count: state.entries.length, bytes: versionsBytes(state) };
        }
        // a failed write (quota) must not look like a captured version: the
        // caller would move the index counts and show the hint for nothing
        if (!(await writeVersions(backend, id, next.state))) {
          return {
            appended: false,
            count: state.entries.length,
            bytes: versionsBytes(state),
            failed: true,
          };
        }
        return {
          appended: true,
          count: next.state.entries.length,
          bytes: versionsBytes(next.state),
        };
      });
    },
    replace(id, state) {
      return serialized(id, async () => {
        const parsed = parseVersions(state);
        return parsed ? writeVersions(backend, id, parsed) : false;
      });
    },
    clear(id) {
      return serialized(id, () => writeVersions(backend, id, emptyVersions()));
    },
  };
};
