import type { Challenge } from "@/lib/challenge";

// Curated by hand; see en.ts for the rules the pool follows.
export const pt: readonly Challenge[] = [
  {
    id: "pt-contains-mar",
    kind: "contains",
    title: "Escreva um palíndromo que contenha a palavra “mar”.",
    word: "mar",
  },
  {
    id: "pt-contains-amor",
    kind: "contains",
    title: "Escreva um palíndromo que contenha a palavra “amor”.",
    word: "amor",
  },
  {
    id: "pt-contains-lua",
    kind: "contains",
    title: "Escreva um palíndromo que contenha a palavra “lua”.",
    word: "lua",
  },
  {
    id: "pt-starts-s",
    kind: "starts",
    title: "Escreva um palíndromo que comece com a letra “s”.",
    word: "s",
  },
  {
    id: "pt-ends-a",
    kind: "ends",
    title: "Escreva um palíndromo que termine com a letra “a”.",
    word: "a",
  },
  {
    id: "pt-center-a",
    kind: "center",
    title: "Escreva um palíndromo com um único “a” no centro exato.",
    center: "a",
  },
  {
    id: "pt-center-ss",
    kind: "center",
    title: "Escreva um palíndromo com “ss” como par central.",
    center: "ss",
  },
  {
    id: "pt-length-15-30",
    kind: "length",
    title: "Escreva um palíndromo com entre 15 e 30 letras.",
    min: 15,
    max: 30,
  },
  {
    id: "pt-length-9-15",
    kind: "length",
    title: "Escreva um palíndromo com entre 9 e 15 letras.",
    min: 9,
    max: 15,
  },
  {
    id: "pt-complete-grama",
    kind: "complete",
    title: "Complete este palíndromo: “A grama”.",
    seed: "A grama",
  },
];
