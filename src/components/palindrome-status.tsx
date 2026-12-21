import { CheckCircleIcon, XCircleIcon } from "@heroicons/react/24/solid";

import { useI18n } from "@/hooks/use-i18n";
import type { MessageKey } from "@/lib/i18n";

// The reader's "what is this text" badge: a verdict on a finished text. The
// editor has its own, writing-status.tsx, because an unfinished text is not a
// failed one. `labels` carries the no-letters wording.
export default function PalindromeStatus({
  hasLetters,
  isPalindrome,
  className = "",
  labels,
}: {
  hasLetters: boolean;
  isPalindrome: boolean;
  className?: string;
  labels?: { empty: MessageKey; palindrome: MessageKey; notPalindrome: MessageKey };
}) {
  const { t } = useI18n();
  const empty = labels?.empty ?? "status.startTyping";
  const palindrome = labels?.palindrome ?? "status.palindrome";
  const notPalindrome = labels?.notPalindrome ?? "status.notPalindrome";

  return (
    <span
      role="status"
      aria-live="polite"
      className={`flex items-center gap-2 text-sm font-medium ${
        !hasLetters ? "text-gray-500" : isPalindrome ? "text-green-700" : "text-red-700"
      } ${className}`}
    >
      {!hasLetters ? (
        <span aria-hidden="true" className="h-4 w-4 shrink-0 rounded-full bg-gray-300" />
      ) : isPalindrome ? (
        <CheckCircleIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
      ) : (
        <XCircleIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
      )}
      {t(!hasLetters ? empty : isPalindrome ? palindrome : notPalindrome)}
    </span>
  );
}
