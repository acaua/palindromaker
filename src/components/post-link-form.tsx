import { useId, useState } from "react";
import type { FormEvent } from "react";
import { ArrowTopRightOnSquareIcon } from "@heroicons/react/24/solid";

import { useI18n } from "@/hooks/use-i18n";
import { atUriFor, parsePostInput } from "@/lib/bluesky-post";

// The form turns a pasted link into a Post reference and hands it to the
// reader. A handle reference is passed on as-is: the reader's own pipeline
// resolves it (useResolvedActor), so the form does not run a second lookup.
// The trade is that an unresolvable handle is reported by the reader, after
// the navigation, instead of under the field.
export default function PostLinkForm({ onSubmitUrl }: { onSubmitUrl: (uri: string) => void }) {
  const { t } = useI18n();
  const [value, setValue] = useState("");
  const [parseError, setParseError] = useState(false);
  const titleId = useId();
  const errorId = useId();

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const ref = parsePostInput(value);
    if (!ref) {
      setParseError(true);
      return;
    }
    setParseError(false);
    onSubmitUrl(ref.kind === "uri" ? ref.uri : atUriFor(ref.handle, ref.rkey));
  };

  return (
    <section aria-labelledby={titleId}>
      <h2 id={titleId} className="text-lg font-semibold text-gray-900">
        {t("post.checkTitle")}
      </h2>
      <p className="mt-1 text-sm text-gray-600">{t("post.checkHint")}</p>
      <form onSubmit={submit} className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input
          type="text"
          inputMode="url"
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setParseError(false);
          }}
          placeholder={t("post.checkPlaceholder")}
          aria-labelledby={titleId}
          aria-invalid={parseError}
          aria-describedby={parseError ? errorId : undefined}
          spellCheck="false"
          className="min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-200 max-md:min-h-11"
        />
        <button
          type="submit"
          disabled={value.trim() === ""}
          className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-violet-700 disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-600 max-md:min-h-11"
        >
          <ArrowTopRightOnSquareIcon aria-hidden="true" className="h-4 w-4" />
          {t("post.checkButton")}
        </button>
      </form>
      {parseError && (
        <p id={errorId} role="alert" className="mt-2 text-sm text-red-700">
          {t("post.checkError")}
        </p>
      )}
    </section>
  );
}
