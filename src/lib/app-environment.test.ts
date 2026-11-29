import { describe, expect, test } from "vite-plus/test";

import { MemoryStorage } from "@/test/storages";
import { openAppEnvironment } from "./app-environment";
import { PREFS_STORAGE_KEY } from "./prefs";

describe("openAppEnvironment", () => {
  test("the stored UI language wins over the browser's", () => {
    const storage = new MemoryStorage();
    storage.setItem(PREFS_STORAGE_KEY, JSON.stringify({ uiLang: "de" }));

    const environment = openAppEnvironment({ storage, detectedLanguages: ["es-MX"] });

    expect(environment.uiLanguage).toBe("de");
  });

  test("the browser's language decides when nothing is stored", () => {
    expect(
      openAppEnvironment({ storage: new MemoryStorage(), detectedLanguages: ["fr-CA"] }).uiLanguage,
    ).toBe("fr");
  });

  test("with neither, the app default is pt", () => {
    expect(
      openAppEnvironment({ storage: new MemoryStorage(), detectedLanguages: null }).uiLanguage,
    ).toBe("pt");
  });

  test("the Preferences store is bound to the injected storage", () => {
    const storage = new MemoryStorage();
    const environment = openAppEnvironment({ storage, detectedLanguages: null });

    environment.prefs.write({ mirrorEnabled: true });

    expect(storage.getItem(PREFS_STORAGE_KEY)).toBe('{"mirrorEnabled":true}');
  });
});
