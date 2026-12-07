import type { Challenge } from "@/lib/challenge";

// Curated by hand: prompts are content, not generated from the dictionary.
// Every word is ordinary, every seed is the first half of a known palindrome,
// and every entry is safe to show in the app.
export const en: readonly Challenge[] = [
  {
    id: "en-contains-moon",
    kind: "contains",
    title: "Write a palindrome that contains the word “moon”.",
    word: "moon",
  },
  {
    id: "en-contains-river",
    kind: "contains",
    title: "Write a palindrome that contains the word “river”.",
    word: "river",
  },
  {
    id: "en-contains-star",
    kind: "contains",
    title: "Write a palindrome that contains the word “star”.",
    word: "star",
  },
  {
    id: "en-starts-s",
    kind: "starts",
    title: "Write a palindrome that starts with the letter “s”.",
    word: "s",
  },
  {
    id: "en-ends-o",
    kind: "ends",
    title: "Write a palindrome that ends with the letter “o”.",
    word: "o",
  },
  {
    id: "en-center-a",
    kind: "center",
    title: "Write a palindrome with a single “a” in the exact center.",
    center: "a",
  },
  {
    id: "en-center-ss",
    kind: "center",
    title: "Write a palindrome with “ss” as its center pair.",
    center: "ss",
  },
  {
    id: "en-length-15-30",
    kind: "length",
    title: "Write a palindrome between 15 and 30 letters long.",
    min: 15,
    max: 30,
  },
  {
    id: "en-length-9-15",
    kind: "length",
    title: "Write a palindrome between 9 and 15 letters long.",
    min: 9,
    max: 15,
  },
  {
    id: "en-complete-man",
    kind: "complete",
    title: "Complete this palindrome: “A man, a plan, a ca”.",
    seed: "A man, a plan, a ca",
  },
];
