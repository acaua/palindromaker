import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";

import { useAppEnvironment } from "@/components/app-environment-context";
import DeletedDocument from "@/components/deleted-document";
import PageHeading from "@/components/page-heading";
import PostLinkForm from "@/components/post-link-form";
import PostReader from "@/components/post-reader";
import Reader from "@/components/reader";
import ReaderMain from "@/components/reader-main";
import { buttonClass, cardClass } from "@/components/ui";
import { useI18n } from "@/hooks/use-i18n";
import { useOpenPost } from "@/hooks/use-open-post";
import { readPostRef } from "@/lib/bluesky-post";
import { readShareText } from "@/lib/share-link";
import { readDocParam, readFromParam } from "@/lib/source-doc";
import { trashFor } from "@/lib/trash";

// as wide as the header, and as tall as the page
const SHELL = "mx-auto flex w-full max-w-3xl flex-1 flex-col xl:max-w-[77rem] xl:px-5";

// The /p route: a destination reached through shared links. Two payloads
// live here — #t= (the text itself) and #b= (a Bluesky post to fetch and
// embed). The fragment is read from router state, not a one-time
// initializer, because pasting a link here navigates to *this same route*
// with a new hash and the page must react.
export default function ReaderPage() {
  const { t } = useI18n();
  const hash = useRouterState({ select: ({ location }) => location.hash });
  const search = useRouterState({ select: ({ location }) => location.searchStr });
  const postRef = useMemo(() => readPostRef(hash), [hash]);
  const shared = useMemo(() => readShareText(hash), [hash]);
  const sourceDocId = useMemo(() => readFromParam(search), [search]);
  const docId = useMemo(() => readDocParam(search), [search]);
  const openPost = useOpenPost();

  // The fragment this page mounted with, held as a mount-time snapshot: a
  // fragment that differs from it arrived in-app — the paste form
  // navigating to this same route with a new hash — so the post reader
  // announces it once the post resolves. A fresh load (or an Explore
  // navigation, which remounts this page) mounts with the fragment
  // already present, so focus is left alone — the same first-mount rule
  // the #t= reader follows (ADR-0005).
  const [mountedHash] = useState(hash);
  const shareArrived = mountedHash !== hash;

  if (postRef) {
    return (
      <ReaderMain>
        <PostReader input={postRef} announce={shareArrived} />
      </ReaderMain>
    );
  }

  if (docId) return <LocalDocReader id={docId} />;

  if (!shared) {
    return (
      <ReaderMain>
        <div className="mx-auto w-full max-w-3xl">
          <PageHeading>{t("reader.empty.title")}</PageHeading>
          <p className="mt-4 text-sm leading-6 text-muted md:text-base md:leading-7">
            {t("reader.empty.body")}
          </p>
          <div className={`mt-6 p-4 ${cardClass}`}>
            <PostLinkForm onSubmitUrl={openPost} />
          </div>
          <p className="mt-6">
            <Link to="/" className={buttonClass({ size: "lg" })}>
              {t("reader.back")}
            </Link>
          </p>
        </div>
      </ReaderMain>
    );
  }

  return (
    <ReaderMain>
      <div className={SHELL}>
        <Reader text={shared} sourceDocId={sourceDocId ?? undefined} />
      </div>
    </ReaderMain>
  );
}

// The library's Read opens the local document by id, so a document longer
// than the share-link cap can be read without putting its text in the URL.
// The reader loads from IndexedDB and "Edit this" returns to the document.
function LocalDocReader({ id }: { id: string }) {
  const { documents, storage } = useAppEnvironment();
  const { t } = useI18n();
  const [text, setText] = useState<string | null | undefined>(undefined);
  const mainRef = useRef<HTMLElement>(null);
  const trash = useMemo(() => trashFor(storage, documents), [storage, documents]);
  const [trashed, setTrashed] = useState(() => trash.has(id) && documents.meta(id) === null);

  useEffect(() => {
    void trash.sweep();
  }, [trash]);

  useEffect(() => {
    if (trashed) return;
    let cancelled = false;
    void documents
      .readText(id)
      .then((value) => {
        if (!cancelled) setText(value);
      })
      .catch(() => {
        if (!cancelled) setText(null);
      });
    return () => {
      cancelled = true;
    };
  }, [documents, id, trashed]);

  // The page mounted on a loading status, so a first load has no heading to
  // focus; once the document resolves, hand focus to the reader's heading.
  useEffect(() => {
    if (text === undefined) return;
    mainRef.current?.querySelector<HTMLElement>("h1")?.focus();
  }, [text]);

  if (trashed) {
    return (
      <ReaderMain>
        <DeletedDocument id={id} onRestored={() => setTrashed(false)} />
      </ReaderMain>
    );
  }

  if (text === undefined) {
    return (
      <ReaderMain mainRef={mainRef}>
        <div className={SHELL}>
          <h1 tabIndex={-1} className="sr-only outline-none">
            {t("reader.localTitle")}
          </h1>
          <p role="status" className="text-sm text-muted">
            {t("home.opening")}
          </p>
        </div>
      </ReaderMain>
    );
  }

  if (text === null) {
    return (
      <ReaderMain mainRef={mainRef}>
        <div className="mx-auto w-full max-w-3xl">
          <PageHeading>{t("editor.notFoundTitle")}</PageHeading>
          <p className="mt-4 text-sm leading-6 text-muted md:text-base md:leading-7">
            {t("editor.notFound")}
          </p>
          <p className="mt-6">
            <Link to="/saved" className={buttonClass({ size: "lg" })}>
              {t("nav.saved")}
            </Link>
          </p>
        </div>
      </ReaderMain>
    );
  }

  return (
    <ReaderMain mainRef={mainRef}>
      <div className={SHELL}>
        <Reader text={text} sourceDocId={id} title={t("reader.localTitle")} />
      </div>
    </ReaderMain>
  );
}
