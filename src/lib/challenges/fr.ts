import type { Challenge } from "@/lib/challenge";

// Curated by hand; see en.ts for the rules the pool follows.
export const fr: readonly Challenge[] = [
  {
    id: "fr-contains-lune",
    kind: "contains",
    title: "Écrivez un palindrome qui contient le mot « lune ».",
    word: "lune",
  },
  {
    id: "fr-contains-mer",
    kind: "contains",
    title: "Écrivez un palindrome qui contient le mot « mer ».",
    word: "mer",
  },
  {
    id: "fr-contains-chat",
    kind: "contains",
    title: "Écrivez un palindrome qui contient le mot « chat ».",
    word: "chat",
  },
  {
    id: "fr-starts-s",
    kind: "starts",
    title: "Écrivez un palindrome qui commence par la lettre « s ».",
    word: "s",
  },
  {
    id: "fr-ends-e",
    kind: "ends",
    title: "Écrivez un palindrome qui se termine par la lettre « e ».",
    word: "e",
  },
  {
    id: "fr-center-a",
    kind: "center",
    title: "Écrivez un palindrome avec un seul « a » au centre exact.",
    center: "a",
  },
  {
    id: "fr-center-ss",
    kind: "center",
    title: "Écrivez un palindrome avec « ss » comme paire centrale.",
    center: "ss",
  },
  {
    id: "fr-length-15-30",
    kind: "length",
    title: "Écrivez un palindrome de 15 à 30 lettres.",
    min: 15,
    max: 30,
  },
  {
    id: "fr-length-9-15",
    kind: "length",
    title: "Écrivez un palindrome de 9 à 15 lettres.",
    min: 9,
    max: 15,
  },
  {
    id: "fr-complete-elu",
    kind: "complete",
    title: "Complétez ce palindrome : « Élu par ».",
    seed: "Élu par",
  },
];
