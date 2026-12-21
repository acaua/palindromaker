import { CheckCircleIcon, EllipsisHorizontalCircleIcon } from "@heroicons/react/24/solid";

import { useI18n } from "@/hooks/use-i18n";
import type { EditorFacts } from "@/lib/editor-facts";
import { lettersLeftText } from "@/lib/i18n";

// Where the text stands while it is being written. An unfinished palindrome is
// work in progress, not a mistake, so it counts down instead of turning red.
// The count changes on nearly every keystroke: it stays outside the live
// region, which only announces the change of state.
export default function WritingStatus({
  facts,
  notice = null,
  className = "",
}: {
  facts: Pick<EditorFacts, "hasLetters" | "isPalindrome" | "lettersLeft">;
  // a passing message (a save) that takes the place of the status
  notice?: string | null;
  className?: string;
}) {
  const { t, lang } = useI18n();
  const { hasLetters, isPalindrome, lettersLeft } = facts;
  const unfinished = hasLetters && !isPalindrome;
  const count = unfinished && lettersLeft !== null ? lettersLeftText(lang, lettersLeft) : null;

  return (
    <span className={`flex items-center gap-2 text-sm font-medium text-gray-700 ${className}`}>
      {notice !== null && <span role="status">{notice}</span>}
      {notice === null && unfinished && (
        <EllipsisHorizontalCircleIcon
          aria-hidden="true"
          className="h-4 w-4 shrink-0 text-gray-500"
        />
      )}
      <span
        role="status"
        aria-live="polite"
        className={`flex items-center gap-2 ${
          !hasLetters ? "text-gray-500" : isPalindrome ? "text-green-700" : ""
        } ${count === null && notice === null ? "" : "sr-only"}`}
      >
        {!hasLetters ? (
          <span aria-hidden="true" className="h-4 w-4 shrink-0 rounded-full bg-gray-300" />
        ) : isPalindrome ? (
          <CheckCircleIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
        ) : null}
        {t(
          !hasLetters
            ? "status.startTyping"
            : isPalindrome
              ? "status.palindrome"
              : "status.unfinished",
        )}
      </span>
      {notice === null && count !== null && <span data-letters-left={lettersLeft}>{count}</span>}
    </span>
  );
}
