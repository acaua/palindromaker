import type { Challenge } from "@/lib/challenge";

// Curated by hand; see en.ts for the rules the pool follows.
export const it: readonly Challenge[] = [
  {
    id: "it-contains-sole",
    kind: "contains",
    title: "Scrivi un palindromo che contenga la parola “sole”.",
    word: "sole",
  },
  {
    id: "it-contains-mare",
    kind: "contains",
    title: "Scrivi un palindromo che contenga la parola “mare”.",
    word: "mare",
  },
  {
    id: "it-contains-luna",
    kind: "contains",
    title: "Scrivi un palindromo che contenga la parola “luna”.",
    word: "luna",
  },
  {
    id: "it-starts-a",
    kind: "starts",
    title: "Scrivi un palindromo che inizi con la lettera “a”.",
    word: "a",
  },
  {
    id: "it-ends-o",
    kind: "ends",
    title: "Scrivi un palindromo che finisca con la lettera “o”.",
    word: "o",
  },
  {
    id: "it-center-a",
    kind: "center",
    title: "Scrivi un palindromo con una sola “a” nel centro esatto.",
    center: "a",
  },
  {
    id: "it-center-ss",
    kind: "center",
    title: "Scrivi un palindromo con “ss” come coppia centrale.",
    center: "ss",
  },
  {
    id: "it-length-15-30",
    kind: "length",
    title: "Scrivi un palindromo lungo tra 15 e 30 lettere.",
    min: 15,
    max: 30,
  },
  {
    id: "it-length-9-15",
    kind: "length",
    title: "Scrivi un palindromo lungo tra 9 e 15 lettere.",
    min: 9,
    max: 15,
  },
  {
    id: "it-complete-topi",
    kind: "complete",
    title: "Completa questo palindromo: “I topi non”.",
    seed: "I topi non",
  },
];
