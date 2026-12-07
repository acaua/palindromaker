import type { Challenge } from "@/lib/challenge";

// Curated by hand; see en.ts for the rules the pool follows.
export const de: readonly Challenge[] = [
  {
    id: "de-contains-mond",
    kind: "contains",
    title: "Schreibe ein Palindrom, das das Wort „Mond“ enthält.",
    word: "Mond",
  },
  {
    id: "de-contains-wald",
    kind: "contains",
    title: "Schreibe ein Palindrom, das das Wort „Wald“ enthält.",
    word: "Wald",
  },
  {
    id: "de-contains-haus",
    kind: "contains",
    title: "Schreibe ein Palindrom, das das Wort „Haus“ enthält.",
    word: "Haus",
  },
  {
    id: "de-starts-e",
    kind: "starts",
    title: "Schreibe ein Palindrom, das mit dem Buchstaben „E“ beginnt.",
    word: "E",
  },
  {
    id: "de-ends-n",
    kind: "ends",
    title: "Schreibe ein Palindrom, das mit dem Buchstaben „n“ endet.",
    word: "n",
  },
  {
    id: "de-center-a",
    kind: "center",
    title: "Schreibe ein Palindrom mit einem einzelnen „a“ in der exakten Mitte.",
    center: "a",
  },
  {
    id: "de-center-ss",
    kind: "center",
    title: "Schreibe ein Palindrom mit „ss“ als Mittelpaar.",
    center: "ss",
  },
  {
    id: "de-length-15-30",
    kind: "length",
    title: "Schreibe ein Palindrom mit 15 bis 30 Buchstaben.",
    min: 15,
    max: 30,
  },
  {
    id: "de-length-9-15",
    kind: "length",
    title: "Schreibe ein Palindrom mit 9 bis 15 Buchstaben.",
    min: 9,
    max: 15,
  },
  {
    id: "de-complete-lager",
    kind: "complete",
    title: "Vervollständige dieses Palindrom: „Lager“.",
    seed: "Lager",
  },
];
