import { useId, useState } from "react";
import type { FormEvent } from "react";
import { MagnifyingGlassIcon } from "@heroicons/react/24/solid";

import { buttonClass, fieldClass } from "@/components/ui";
import { useI18n } from "@/hooks/use-i18n";
import { normalizeAccount } from "@/lib/bluesky-account";

export default function AccountForm({
  onSubmitAccount,
}: {
  onSubmitAccount: (account: string) => void;
}) {
  const { t } = useI18n();
  const [value, setValue] = useState("");
  const [error, setError] = useState(false);
  const titleId = useId();
  const errorId = useId();

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const account = normalizeAccount(value);
    if (!account) {
      setError(true);
      return;
    }
    setError(false);
    onSubmitAccount(account);
  };

  return (
    <section aria-labelledby={titleId}>
      <h2 id={titleId} className="text-lg font-semibold text-gray-900">
        {t("account.formTitle")}
      </h2>
      <p className="mt-1 text-sm text-gray-600">{t("account.formHint")}</p>
      <form onSubmit={submit} className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input
          type="text"
          inputMode="url"
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setError(false);
          }}
          placeholder={t("account.placeholder")}
          aria-labelledby={titleId}
          aria-invalid={error}
          aria-describedby={error ? errorId : undefined}
          spellCheck="false"
          className={`${fieldClass} flex-1`}
        />
        <button
          type="submit"
          disabled={value.trim() === ""}
          className={buttonClass({ size: "lg" })}
        >
          <MagnifyingGlassIcon aria-hidden="true" className="h-4 w-4" />
          {t("account.button")}
        </button>
      </form>
      {error && (
        <p id={errorId} role="alert" className="mt-2 text-sm text-red-700">
          {t("account.invalid")}
        </p>
      )}
    </section>
  );
}
