import { readFileSync } from "node:fs";
import { describe, expect, test } from "vite-plus/test";

import { buildDictionary, LANGUAGES, mirrorMatch } from "@/lib/dictionary";
import { EXAMPLE_SEARCHES } from "@/lib/example-searches";

describe("EXAMPLE_SEARCHES", () => {
  test.each(LANGUAGES.map(({ code }) => code))(
    "every %s example is in its dictionary and earns a badge",
    (code) => {
      const file = new URL(`../../public/dictionary/${code}.txt`, import.meta.url);
      const dictionary = buildDictionary(readFileSync(file, "utf8"));
      for (const word of EXAMPLE_SEARCHES[code]) {
        expect(dictionary.words, word).toContain(word);
        expect(mirrorMatch(dictionary, word), word).not.toBeNull();
      }
    },
  );
});
