import type { Challenge } from "@/lib/challenge";

// Curated by hand; see en.ts for the rules the pool follows.
export const es: readonly Challenge[] = [
  {
    id: "es-contains-sol",
    kind: "contains",
    title: "Escribe un palíndromo que contenga la palabra “sol”.",
    word: "sol",
  },
  {
    id: "es-contains-luna",
    kind: "contains",
    title: "Escribe un palíndromo que contenga la palabra “luna”.",
    word: "luna",
  },
  {
    id: "es-contains-mar",
    kind: "contains",
    title: "Escribe un palíndromo que contenga la palabra “mar”.",
    word: "mar",
  },
  {
    id: "es-starts-a",
    kind: "starts",
    title: "Escribe un palíndromo que empiece con la letra “a”.",
    word: "a",
  },
  {
    id: "es-ends-o",
    kind: "ends",
    title: "Escribe un palíndromo que termine con la letra “o”.",
    word: "o",
  },
  {
    id: "es-center-a",
    kind: "center",
    title: "Escribe un palíndromo con una sola “a” en el centro exacto.",
    center: "a",
  },
  {
    id: "es-center-aa",
    kind: "center",
    title: "Escribe un palíndromo con “aa” como pareja central.",
    center: "aa",
  },
  {
    id: "es-length-15-30",
    kind: "length",
    title: "Escribe un palíndromo de entre 15 y 30 letras.",
    min: 15,
    max: 30,
  },
  {
    id: "es-length-9-15",
    kind: "length",
    title: "Escribe un palíndromo de entre 9 y 15 letras.",
    min: 9,
    max: 15,
  },
  {
    id: "es-complete-anita",
    kind: "complete",
    title: "Completa este palíndromo: “Anita lava”.",
    seed: "Anita lava",
  },
];
