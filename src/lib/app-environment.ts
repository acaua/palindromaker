import { openContentBackend } from "@/lib/content-backend";
import type { ContentBackend } from "@/lib/content-backend";
import { documentsFor } from "@/lib/documents";
import { versionsFor } from "@/lib/versions";
import type { VersionsStore } from "@/lib/versions";
import type { DocumentsStore } from "@/lib/documents";
import { detectUiLanguage, resolveUiLanguage } from "@/lib/i18n";
import type { UiLanguage } from "@/lib/i18n";
import { prefsFor } from "@/lib/prefs";
import type { PrefsStore } from "@/lib/prefs";
import { localStorageOrNull, sessionStorageOrNull } from "@/lib/storage";
import type { StorageLike } from "@/lib/storage";
import { browserPresence } from "@/lib/tab-presence";
import type { Presence } from "@/lib/tab-presence";
import { windowSessionFor } from "@/lib/window-session";
import type { WindowSessionStore } from "@/lib/window-session";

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
  // the current/pending document pointers for this window only
  windowSession: WindowSessionStore;
  // which tab is editing each document; advisory, backed by Web Locks where
  // the browser has them
  presence: Presence;
  uiLanguage: UiLanguage;
  // Document bodies and timelines live in IndexedDB (localStorage is the
  // fallback and the legacy read path); the index and preferences stay in
  // localStorage so the library can render synchronously.
  backend: ContentBackend;
  documents: DocumentsStore;
  versions: VersionsStore;
}

export const openAppEnvironment = ({
  storage = localStorageOrNull(),
  detectedLanguages = detectUiLanguage(),
  backend,
  windowStorage = sessionStorageOrNull(),
  presence = browserPresence(),
}: {
  storage?: StorageLike | null;
  detectedLanguages?: readonly string[] | null;
  backend?: ContentBackend;
  windowStorage?: StorageLike | null;
  presence?: Presence;
} = {}): AppEnvironment => {
  const prefs = prefsFor(storage);
  // the UI language is a page-load decision: a stored choice, else the
  // browser's, else the app default
  const uiLanguage = resolveUiLanguage(prefs.read().uiLang, detectedLanguages);
  const content = backend ?? openContentBackend({ storage });
  return {
    storage,
    prefs,
    windowSession: windowSessionFor(windowStorage),
    presence,
    uiLanguage,
    backend: content,
    documents: documentsFor(storage, content),
    versions: versionsFor(content),
  };
};
