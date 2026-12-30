import { LANGUAGES } from "@/lib/dictionary";
import type { Language } from "@/lib/dictionary";
import { UI_LANGUAGES } from "@/lib/i18n";
import type { UiLanguage } from "@/lib/i18n";
import { readJson } from "@/lib/storage";
import type { StorageLike } from "@/lib/storage";

export const PREFS_STORAGE_KEY = "palindromaker:prefs:v1";

// one owner for the preference keys, their types and their defaults.
// Every stored value is optional; a missing or unrecognized one falls back
// to the default below — except uiLang, which has none: the stored pref
// wins, else the browser's languages, else the app default.
export interface Prefs {
  lang?: Language;
  // whether `lang` was a deliberate choice. Until it is, the daily prompt
  // and the word finder follow the UI language instead of the pt-br default.
  langChosen?: boolean;
  uiLang?: UiLanguage;
  mirrorEnabled?: boolean;
  // the finder below the editor on small screens, and the one beside it on
  // wide ones: two layouts, two choices
  finderOpen?: boolean;
  dockedFinderOpen?: boolean;
  // the document model's pointers: where Home goes, and the last document
  // created without a library entry (cleaned up on the next creation)
  lastDocId?: string;
  pendingDocId?: string;
  // the one-time "a version was saved" hint
  versionHintSeen?: boolean;
}

export const DEFAULT_PREFS = {
  lang: "pt-br",
  langChosen: false,
  // a first palindrome is easiest when it is one from the first letter; a
  // switch to writing freely is remembered
  mirrorEnabled: true,
  // Below the editor the finder is an invitation, not the opening state: the
  // "Find words" control is the way in. Beside it, it covers nothing.
  finderOpen: false,
  dockedFinderOpen: true,
} as const;

export interface DefaultedPrefs extends Prefs {
  lang: Language;
  langChosen: boolean;
  mirrorEnabled: boolean;
  finderOpen: boolean;
  dockedFinderOpen: boolean;
}

// the validated stored preferences, without defaults: what writePrefs
// merges onto, so a write stores only keys actually set — never the
// defaults below
const decodePrefs = (storage: StorageLike | null): Prefs => {
  const parsed = readJson(storage, PREFS_STORAGE_KEY);
  if (typeof parsed !== "object" || parsed === null) return {};

  const {
    lang,
    langChosen,
    uiLang,
    mirrorEnabled,
    finderOpen,
    dockedFinderOpen,
    lastDocId,
    pendingDocId,
    versionHintSeen,
  } = parsed as {
    lang?: unknown;
    langChosen?: unknown;
    uiLang?: unknown;
    mirrorEnabled?: unknown;
    finderOpen?: unknown;
    dockedFinderOpen?: unknown;
    lastDocId?: unknown;
    pendingDocId?: unknown;
    versionHintSeen?: unknown;
  };
  const prefs: Prefs = {};
  if (typeof lang === "string" && LANGUAGES.some((info) => info.code === lang)) {
    prefs.lang = lang as Language;
    // a lang stored before the flag existed came from an explicit choice
    // (the defaults are never written), so keep the user's language
    prefs.langChosen = true;
  }
  if (typeof langChosen === "boolean") {
    prefs.langChosen = langChosen;
  }
  if (typeof uiLang === "string" && (UI_LANGUAGES as readonly string[]).includes(uiLang)) {
    prefs.uiLang = uiLang as UiLanguage;
  }
  if (typeof mirrorEnabled === "boolean") {
    prefs.mirrorEnabled = mirrorEnabled;
  }
  if (typeof finderOpen === "boolean") {
    prefs.finderOpen = finderOpen;
  }
  if (typeof dockedFinderOpen === "boolean") {
    prefs.dockedFinderOpen = dockedFinderOpen;
  }
  if (typeof lastDocId === "string" && lastDocId !== "") {
    prefs.lastDocId = lastDocId;
  }
  if (typeof pendingDocId === "string" && pendingDocId !== "") {
    prefs.pendingDocId = pendingDocId;
  }
  if (typeof versionHintSeen === "boolean") {
    prefs.versionHintSeen = versionHintSeen;
  }
  return prefs;
};

// loads UI preferences, keeping only recognized languages and booleans;
// anything unexpected falls back to the defaults above
export const readPrefs = (storage: StorageLike | null): DefaultedPrefs => ({
  ...DEFAULT_PREFS,
  ...decodePrefs(storage),
});

// merges a patch into the stored UI preferences: best effort, so storage
// failures never break the interaction that triggered the write
export const writePrefs = (storage: StorageLike | null, patch: Prefs): void => {
  if (!storage) return;
  try {
    const merged = { ...decodePrefs(storage), ...patch };
    // writing a language is itself an explicit choice; callers should not
    // have to remember the companion flag
    if (patch.lang !== undefined && patch.langChosen === undefined) {
      merged.langChosen = true;
    }
    storage.setItem(PREFS_STORAGE_KEY, JSON.stringify(merged));
  } catch {
    // storage full or blocked: best effort, keep going
  }
};

// The storage-bound view of the codec above.
export interface PrefsStore {
  read: () => DefaultedPrefs;
  write: (patch: Prefs) => void;
}

export const prefsFor = (storage: StorageLike | null): PrefsStore => ({
  read: () => readPrefs(storage),
  write: (patch) => writePrefs(storage, patch),
});
