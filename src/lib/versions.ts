import checkPalindrome from "@/lib/check-palindrome";
import type { ContentBackend } from "@/lib/content-backend";
import { versionsKey } from "@/lib/content-keys";
import { asRecord, asString } from "@/lib/json";
import { letterCountOf } from "@/lib/letters";
import { localId } from "@/lib/local-id";

// One document's timeline. Versions are full-text snapshots of the reading,
// not diffs: simple, restorable and bounded by a small cap.
//
// Two guarantees make the timeline safe to rely on:
// - a pinned version (the star's snapshot) is never rewritten by coalescing
//   and never dropped by the normal caps;
// - a palindromic version is never rewritten either. Mirror editing keeps the
//   text a palindrome while it is deleted, so "palindrome in, non-palindrome
//   out" would not have protected the reading the app exists for.

export { versionsKey };
// The per-version text cap. Sharing and the reader stop at the much smaller
// MAX_SHARE_TEXT; a document itself is not truncated. IndexedDB gives the
// timeline room, so a long reading can now keep several versions instead of
// only the newest one.
export const MAX_VERSION_TEXT = 100_000;
export const MAX_VERSIONS = 30;
export const MAX_VERSION_BYTES = 200_000;
export const MIN_VERSION_LETTERS = 3;
// Pins are exempt from the ordinary caps, but not from storage: the newest
// MAX_PINNED entries within MAX_PINNED_BYTES are kept, and the oldest pin is
// released (it becomes an ordinary version) when either bound is crossed.
export const MAX_PINNED = 50;
export const MAX_PINNED_BYTES = 1_000_000;
// Consecutive automatic captures in one writing session replace the newest
// auto version instead of piling up one every five-second pause. A manual,
// share or boundary version ends the run, and a pinned or palindromic entry is
// never replaced.
export const AUTO_COALESCE_MS = 10 * 60 * 1000;

export type VersionKind = "auto" | "manual" | "share" | "boundary";

export interface Version {
  id: string;
  text: string;
  at: string;
  kind: VersionKind;
  pinned?: boolean;
  palindromic?: boolean;
}

export interface VersionsState {
  version: 1;
  entries: Version[];
}

// Why an append did not change the timeline. `duplicate` is a safe no-op (the
// newest version already holds this text), the length reasons are the policy,
// and `failed` is the storage problem a caller must report.
export type AppendReason = "duplicate" | "too_long" | "too_short" | "failed";

export const emptyVersions = (): VersionsState => ({ version: 1, entries: [] });

const KINDS: readonly VersionKind[] = ["auto", "manual", "share", "boundary"];
const isDate = (value: unknown): value is string =>
  typeof value === "string" && !Number.isNaN(Date.parse(value));

const readsAsPalindrome = (text: string): boolean => checkPalindrome(text).isPalindrome;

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
  return {
    id,
    text,
    at,
    kind: (kind ?? "auto") as VersionKind,
    pinned: entry.pinned === true,
    // stored flags are trusted; entries written before the flag existed are
    // classified once, on read
    palindromic:
      typeof entry.palindromic === "boolean" ? entry.palindromic : readsAsPalindrome(text),
  };
};

export const versionsBytes = (state: VersionsState): number =>
  state.entries.reduce((total, entry) => total + entry.text.length, 0);

const exceedsCaps = (entries: readonly Version[]): boolean => {
  // pins have their own budget: the ordinary 30-version / 200k caps apply to
  // the draft history, so a shelf of kept readings cannot starve it
  let count = 0;
  let bytes = 0;
  for (const entry of entries) {
    if (entry.pinned) continue;
    count += 1;
    bytes += entry.text.length;
  }
  return count > MAX_VERSIONS || bytes > MAX_VERSION_BYTES;
};

const dropFirst = (entries: Version[], predicate: (entry: Version) => boolean): boolean => {
  const index = entries.findIndex(predicate);
  if (index === -1) return false;
  entries.splice(index, 1);
  return true;
};

const prune = (entries: Version[]): Version[] => {
  const kept = [...entries];
  // The pin budget is enforced first, oldest pin first; a released pin stays
  // in the timeline as an ordinary version and then faces the normal caps.
  let pins = kept.filter((entry) => entry.pinned);
  let pinBytes = pins.reduce((total, entry) => total + entry.text.length, 0);
  while (pins.length > MAX_PINNED || pinBytes > MAX_PINNED_BYTES) {
    const oldest = pins[0];
    if (!oldest) break;
    pins = pins.slice(1);
    pinBytes -= oldest.text.length;
    const index = kept.findIndex((entry) => entry.id === oldest.id);
    if (index !== -1) kept[index] = { ...kept[index], pinned: false };
  }
  // Ordinary caps drop drafts first, then palindromes; a palindrome is the
  // reading worth keeping, so it ages out last.
  while (exceedsCaps(kept) && dropFirst(kept, (entry) => !entry.pinned && !entry.palindromic)) {
    // keep dropping non-palindromes while the caps are exceeded
  }
  while (exceedsCaps(kept) && dropFirst(kept, (entry) => !entry.pinned)) {
    // then the oldest palindromes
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

export interface AppendVersionOptions {
  text: string;
  at: string;
  kind: VersionKind;
  // a pin is the star's snapshot: it may be shorter than the capture floor
  pinned?: boolean;
}

export interface AppendVersionResult {
  state: VersionsState;
  appended: boolean;
  reason?: AppendReason;
  // true once the newest version holds this text as a pin (a duplicate pin is
  // a safe no-op that still counts as kept)
  pinned?: boolean;
}

export const appendVersion = (
  state: VersionsState,
  { text, at, kind, pinned = false }: AppendVersionOptions,
): AppendVersionResult => {
  if (text.trim() === "") return { state, appended: false, reason: "too_short" };
  if (text.length > MAX_VERSION_TEXT) return { state, appended: false, reason: "too_long" };
  if (!pinned && letterCountOf(text) < MIN_VERSION_LETTERS) {
    return { state, appended: false, reason: "too_short" };
  }

  const last = state.entries[state.entries.length - 1];
  if (last && last.text === text) {
    // the text is already safe; a star turns the existing entry into the pin
    if (pinned && !last.pinned) {
      const entries = [...state.entries];
      entries[entries.length - 1] = { ...last, pinned: true };
      return { state: { version: 1, entries }, appended: true, pinned: true };
    }
    return { state, appended: false, reason: "duplicate", pinned: last.pinned === true };
  }

  if (
    last &&
    kind === "auto" &&
    last.kind === "auto" &&
    !last.pinned &&
    !last.palindromic &&
    Date.parse(at) - Date.parse(last.at) <= AUTO_COALESCE_MS
  ) {
    const entries = [...state.entries];
    entries[entries.length - 1] = {
      ...last,
      text,
      at,
      palindromic: readsAsPalindrome(text),
    };
    return { state: { version: 1, entries: prune(entries) }, appended: true, pinned: false };
  }

  const entry: Version = { id: localId(), text, at, kind, palindromic: readsAsPalindrome(text) };
  if (pinned) entry.pinned = true;
  return {
    state: { version: 1, entries: prune([...state.entries, entry]) },
    appended: true,
    pinned,
  };
};

export const mergeVersions = (
  current: VersionsState,
  imported: readonly Version[],
): VersionsState => {
  const entries = current.entries.map((entry) => ({ ...entry }));
  const byKey = new Map<string, number>();
  entries.forEach((entry, index) => byKey.set(`${entry.at}|${entry.text}`, index));
  for (const entry of imported) {
    const key = `${entry.at}|${entry.text}`;
    const index = byKey.get(key);
    if (index !== undefined) {
      // the same reading on both sides: never let an import lose a pin or
      // the (derived) palindrome flag
      const existing = entries[index];
      const upgraded = {
        ...existing,
        pinned: existing.pinned || entry.pinned === true,
        palindromic: existing.palindromic || entry.palindromic === true,
      };
      entries[index] = upgraded;
      continue;
    }
    byKey.set(key, entries.length);
    entries.push({ ...entry });
  }
  entries.sort((left, right) => {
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
  reason?: AppendReason;
  // true when the newest version now holds the text as a pin
  pinned?: boolean;
}

// What a capture did, in the vocabulary every caller shares. `present` is the
// safe no-op (the text is already pinned/kept) and must never be confused with
// `failed`, the only outcome a caller has to report.
export type AppendOutcome = "saved" | "present" | "skipped" | "too_long" | "failed";

export const appendOutcome = (result: VersionAppend): AppendOutcome => {
  if (result.failed) return "failed";
  if (result.appended) return "saved";
  if (result.reason === "duplicate") return "present";
  if (result.reason === "too_long") return "too_long";
  return "skipped";
};

export interface VersionPin {
  ok: boolean;
  count: number;
  bytes: number;
  // whether the requested version is pinned after the budget is applied; a
  // pin that released itself at the cap reports false
  pinned: boolean;
}

export interface VersionsStore {
  read: (id: string) => Promise<VersionsRead>;
  pin: (id: string, versionId: string, pinned: boolean) => Promise<VersionPin>;
  append: (
    id: string,
    entry: { text: string; at?: string; kind: VersionKind; pinned?: boolean },
  ) => Promise<VersionAppend>;
  replace: (id: string, state: VersionsState) => Promise<boolean>;
  clear: (id: string) => Promise<boolean>;
  // the drawer's ordinary Clear: kept readings are not the user's to lose
  clearUnpinned: (id: string) => Promise<boolean>;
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
    pin(id, versionId, pinned) {
      return serialized(id, async () => {
        const { state, corrupt } = await readVersions(backend, id);
        const fail = (): VersionPin => ({
          ok: false,
          count: state.entries.length,
          bytes: versionsBytes(state),
          pinned: false,
        });
        if (corrupt) return fail();
        const index = state.entries.findIndex((entry) => entry.id === versionId);
        if (index === -1) return fail();
        const entries = [...state.entries];
        entries[index] = { ...entries[index], pinned };
        const next = prune(entries);
        if (!(await writeVersions(backend, id, { version: 1, entries: next }))) return fail();
        return {
          ok: true,
          count: next.length,
          bytes: versionsBytes({ version: 1, entries: next }),
          pinned: next.find((entry) => entry.id === versionId)?.pinned === true,
        };
      });
    },
    append(id, { text, at = new Date().toISOString(), kind, pinned = false }) {
      return serialized(id, async () => {
        const { state, corrupt } = await readVersions(backend, id);
        if (corrupt) {
          return {
            appended: false,
            count: 0,
            bytes: 0,
            failed: true,
            reason: "failed",
          };
        }
        const next = appendVersion(state, { text, at, kind, pinned });
        if (!next.appended) {
          return {
            appended: false,
            count: state.entries.length,
            bytes: versionsBytes(state),
            reason: next.reason,
            pinned: next.pinned,
          };
        }
        // a failed write (quota) must not look like a captured version: the
        // caller would move the index counts and show the hint for nothing
        if (!(await writeVersions(backend, id, next.state))) {
          return {
            appended: false,
            count: state.entries.length,
            bytes: versionsBytes(state),
            failed: true,
            reason: "failed",
            pinned: false,
          };
        }
        return {
          appended: true,
          count: next.state.entries.length,
          bytes: versionsBytes(next.state),
          pinned: next.pinned,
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
    clearUnpinned(id) {
      return serialized(id, async () => {
        const { state, corrupt } = await readVersions(backend, id);
        if (corrupt) return false;
        const kept = state.entries.filter((entry) => entry.pinned);
        return writeVersions(backend, id, { version: 1, entries: kept });
      });
    },
  };
};
