import type { Challenge } from "@/lib/challenge";
import type { Language } from "@/lib/dictionary";

import { de } from "./de";
import { en } from "./en";
import { es } from "./es";
import { fr } from "./fr";
import { it } from "./it";
import { pt } from "./pt";

// One curated pool per dictionary language. The pool language is the
// language the prompt is written in and the language the writer is working
// in; the rest of the interface still follows the UI language.
export const CHALLENGES: Record<Language, readonly Challenge[]> = {
  "pt-br": pt,
  en,
  es,
  de,
  fr,
  it,
};
