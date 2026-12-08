import { useId, useState } from "react";
import type { FormEvent } from "react";
import { ArrowTopRightOnSquareIcon } from "@heroicons/react/24/solid";

import { buttonClass, fieldClass } from "@/components/ui";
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
          className={`${fieldClass} flex-1`}
        />
        <button
          type="submit"
          disabled={value.trim() === ""}
          className={buttonClass({ size: "lg" })}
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
