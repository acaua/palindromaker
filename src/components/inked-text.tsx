import type { InkedRun } from "@/lib/inked-text";

// A palindrome inside a card, in its two inks.
export default function InkedText({ runs }: { runs: InkedRun[] }) {
  return runs.map((run) => (
    <span key={run.start} className={run.className}>
      {run.text}
    </span>
  ));
}
