import type { Language } from "@/lib/dictionary";

// A few starting points per dictionary, so the empty panel shows what a search
// does. Each is a word whose mirror is also a word (live/evil, amor/roma) or a
// palindrome, the two things the result badges mark.
export const EXAMPLE_SEARCHES: Record<Language, readonly string[]> = {
  en: ["live", "star", "level"],
  "pt-br": ["amor", "ovo", "socorram"],
  es: ["amor", "ojo", "reconocer"],
  de: ["leben", "neben", "nie"],
  fr: ["radar", "non", "été"],
  it: ["amor", "otto", "ala"],
};
