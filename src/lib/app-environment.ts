import { documentsFor } from "@/lib/documents";
import { versionsFor } from "@/lib/versions";
import type { VersionsStore } from "@/lib/versions";
import type { DocumentsStore } from "@/lib/documents";
import { detectUiLanguage, resolveUiLanguage } from "@/lib/i18n";
import type { UiLanguage } from "@/lib/i18n";
import { prefsFor } from "@/lib/prefs";
import type { PrefsStore } from "@/lib/prefs";
import { localStorageOrNull } from "@/lib/storage";
import type { StorageLike } from "@/lib/storage";

// The one mount-time answer about this browser session: which storage the app
// reads and writes, the Preferences store bound to it, and the resolved UI
// language. Every component used to reach for a page-global store (and the
// editor session silently rebound it); the environment is opened once by App
// and handed down, so the initialization order lives in one place and the
// storage is resolved once. Consumers that need current Preferences (the
// editor session, the finder's language) read the store at their own mount.
export interface AppEnvironment {
  storage: StorageLike | null;
  prefs: PrefsStore;
  uiLanguage: UiLanguage;
  // the local document index and timelines, bound to the same storage as
  // everything else; both are stateless codecs over that storage
  documents: DocumentsStore;
  versions: VersionsStore;
}

export const openAppEnvironment = ({
  storage = localStorageOrNull(),
  detectedLanguages = detectUiLanguage(),
}: {
  storage?: StorageLike | null;
  detectedLanguages?: readonly string[] | null;
} = {}): AppEnvironment => {
  const prefs = prefsFor(storage);
  // the UI language is a page-load decision: a stored choice, else the
  // browser's, else the app default
  const uiLanguage = resolveUiLanguage(prefs.read().uiLang, detectedLanguages);
  return {
    storage,
    prefs,
    uiLanguage,
    documents: documentsFor(storage),
    versions: versionsFor(storage),
  };
};
