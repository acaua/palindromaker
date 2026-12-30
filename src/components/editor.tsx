import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { RefObject } from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { redoDepth, undoDepth } from "@tiptap/pm/history";

import { useAppEnvironment } from "@/components/app-environment-context";
import BlankPage from "@/components/blank-page";
import ChallengeBanner from "@/components/challenge-banner";
import ContinueLast from "@/components/continue-last";
import ForkNotice from "@/components/fork-notice";
import HistoryDrawer from "@/components/history-drawer";
import MirrorArc from "@/components/mirror-arc";
import MirrorSwitch from "@/components/mirror-switch";
import { useFinishingMoment } from "@/hooks/use-finishing-moment";
import { useI18n } from "@/hooks/use-i18n";
import { evaluateChallenge } from "@/lib/challenge";
import type { AttachedChallenge } from "@/lib/challenge";
import { challengeProgressFor } from "@/lib/challenge-progress";
import type { ChallengeProgress } from "@/lib/challenge-progress";
import type { ReplaceOutcome } from "@/lib/document-session";
import { EMPTY_FACTS, editorFacts } from "@/lib/editor-facts";
import { captureError } from "@/lib/error-reporting";
import { extensions, schema } from "@/lib/editor-schema";
import { clearForkNotice, hasForkNotice } from "@/lib/fork-notice";
import { countEvent } from "@/lib/goatcounter";
import type { SessionSeed } from "@/lib/editor-session";
import { getUiLanguage, interpolate, translate } from "@/lib/i18n";
import { mirrorEnabled } from "@/lib/mirror-extension";
import { formatClockTime } from "@/lib/relative-time";
import { isSample, sampleContent } from "@/lib/sample";
import { textToDoc } from "@/lib/share-link";
import type { Version, VersionKind } from "@/lib/versions";
import { DEFAULT_WORD_INSERT_MODE, wordInsertMode } from "@/lib/word-insert";
import { editorDocumentAdapter, useDocumentSession } from "@/hooks/use-document-session";
import { cardClass, palindromeSurfaceClass } from "@/components/ui";
import StatusBar from "@/components/status-bar";
import type { SaveStatus } from "@/components/status-bar";
import WordFinder from "@/components/word-finder";
import WorkAtRisk from "@/components/work-at-risk";

export interface FinderHandle {
  open: boolean;
  show: () => void;
  close: () => void;
  triggerRef: RefObject<HTMLButtonElement | null>;
}

const FEEDBACK_MS = 2600;

export default function Editor({
  session,
  finder,
  challenge = null,
  onForked,
  onContinue,
}: {
  session: SessionSeed;
  finder: FinderHandle;
  // null when the document was not opened from the daily challenge
  challenge?: AttachedChallenge | null;
  // a save lost the revision race and this tab's text is a new copy; the page
  // moves this tab there
  onForked?: (newDocId: string) => void;
  // a blank new document offers the last edited one; the page moves this tab
  // there
  onContinue?: (docId: string) => void;
}) {
  const { prefs, storage, versions, windowSession } = useAppEnvironment();
  const { t, lang } = useI18n();

  const editorExtensions = useMemo(
    () =>
      extensions({
        enabled: session.mirrorEnabled,
        onChange: (enabled) => prefs.write({ mirrorEnabled: enabled }),
      }),
    [session.mirrorEnabled, prefs],
  );
  const editorProps = useMemo(
    () => ({
      attributes: {
        "aria-label": translate(getUiLanguage(), "editor.ariaLabel"),
        "aria-multiline": "true",
        role: "textbox",
        spellcheck: "false",
        // the room below the text is where the hint line goes, so the hint can
        // come and go without moving anything
        class: `min-h-[14.375rem] min-w-0 pb-16 md:min-h-[18.75rem] ${palindromeSurfaceClass}`,
      },
    }),
    [],
  );

  // Focus the editor on mount only on a fine pointer. On phones a mount-time
  // focus would raise the software keyboard as soon as a document opens.
  const [autofocus] = useState<"end" | false>(() =>
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: fine)").matches
      ? "end"
      : false,
  );

  const editor = useEditor({
    extensions: editorExtensions,
    content: session.content,
    autofocus,
    editorProps,
  });

  const insertMode = useEditorState({
    editor,
    selector: ({ editor }) =>
      editor ? wordInsertMode(editor.state, mirrorEnabled(editor.state)) : DEFAULT_WORD_INSERT_MODE,
  });

  const facts = useEditorState({
    editor,
    selector: ({ editor }) => (editor ? editorFacts(editor.state) : EMPTY_FACTS),
  });
  const currentFacts = facts ?? (editor ? editorFacts(editor.state) : EMPTY_FACTS);

  // primitives, so a keystroke that does not change availability never
  // re-renders the footer because of the selectors themselves
  const canUndo = useEditorState({
    editor,
    selector: ({ editor }) => (editor ? undoDepth(editor.state) > 0 : false),
  });
  const canRedo = useEditorState({
    editor,
    selector: ({ editor }) => (editor ? redoDepth(editor.state) > 0 : false),
  });

  // A primitive, so the banner only re-renders when the answer changes, not
  // on every keystroke the selector runs.
  const challengeStatus = useEditorState({
    editor,
    selector: ({ editor }) =>
      editor && challenge
        ? evaluateChallenge(challenge.challenge, editorFacts(editor.state).raw)
        : null,
  });

  const finishing = useFinishingMoment(editor, challenge?.challenge ?? null);

  // A day rollover is a new reading: derive the progress for the challenge's
  // own day, and keep the completion write in state so it renders at once.
  const [storedChallengeProgress, setStoredChallengeProgress] = useState<{
    day: string;
    progress: ChallengeProgress;
  } | null>(null);
  const challengeProgress =
    challenge === null
      ? null
      : storedChallengeProgress?.day === challenge.today
        ? storedChallengeProgress.progress
        : challengeProgressFor(storage).read(challenge.today);
  const recordedChallengeRef = useRef<string | null>(null);

  // Completing today's prompt extends the streak exactly once. Practice
  // (another day's prompt) still reads "complete", but never writes.
  useEffect(() => {
    if (!challenge || !challenge.counts || challengeStatus !== "met") return;
    const key = `${challenge.challenge.id}:${challenge.today}`;
    if (recordedChallengeRef.current === key) return;
    recordedChallengeRef.current = key;
    const result = challengeProgressFor(storage).complete({
      day: challenge.today,
      today: challenge.today,
      challengeId: challenge.challenge.id,
    });
    if (result.counted) countEvent("challenge-complete");
    setStoredChallengeProgress({ day: challenge.today, progress: result.progress });
  }, [challenge, challengeStatus, storage]);

  // a first automatic version is worth telling the user about once. The pref
  // is written when the hint is actually rendered, not when it is captured:
  // leaving the editor flushes a version on unmount, and that must not consume
  // the one-time hint unseen.
  const [hintVisible, setHintVisible] = useState(false);
  const onCaptured = useCallback(
    (kind: VersionKind) => {
      if (kind !== "auto") return;
      if (prefs.read().versionHintSeen === true) return;
      setHintVisible(true);
    },
    [prefs],
  );
  useEffect(() => {
    if (!hintVisible) return;
    prefs.write({ versionHintSeen: true });
  }, [hintVisible, prefs]);
  const [risk, setRisk] = useState<"save" | "version" | null>(null);
  const onSaveProblem = useCallback(() => {
    captureError(new Error("Autosave failed"), "save");
    setRisk("save");
  }, []);
  const onVersionProblem = useCallback(() => {
    captureError(new Error("Version capture failed"), "version");
    setRisk("version");
  }, []);
  const onPersisted = useCallback(() => {
    setRisk(null);
    // once the document is indexed its pending pointer is stale: another
    // window deleting the document must not leave this window thinking a
    // blank pending draft is still alive
    if (windowSession.read().pendingDocId === session.docId) {
      windowSession.write({ pendingDocId: "" });
    }
    if (prefs.read().pendingDocId === session.docId) {
      prefs.write({ pendingDocId: "" });
    }
  }, [prefs, session.docId, windowSession]);
  useEffect(() => {
    if (storage === null) captureError(new Error("Site storage is unavailable"), "storage");
  }, [storage]);

  // the TipTap adapter is the session's only editor dependency; the session
  // core itself is editor-free
  const documentAdapter = useMemo(() => (editor ? editorDocumentAdapter(editor) : null), [editor]);
  const {
    session: doc,
    snapshot,
    title,
    changeTitle,
    commitTitle,
  } = useDocumentSession({
    document: documentAdapter,
    seed: session,
    raw: currentFacts.raw,
    schema,
    onCaptured,
    onFailed: onVersionProblem,
    onSaved: onPersisted,
    onSaveError: onSaveProblem,
    onForked,
  });

  // When the text flips from a palindrome to not, offer the newest stored
  // palindromic reading once. The trigger is a primitive transition, so this
  // effect never runs per keystroke; a lookup that finishes after the text
  // changed again is dropped.
  const [palindromeRestore, setPalindromeRestore] = useState<Version | null>(null);
  const [restoreProblem, setRestoreProblem] = useState(false);
  const rawRef = useRef(currentFacts.raw);
  const previousPalindromeRef = useRef<boolean | null>(null);
  const restoreLookupRef = useRef(0);
  const isPalindrome = facts?.isPalindrome;
  const hasLetters = facts?.hasLetters;
  useEffect(() => {
    rawRef.current = currentFacts.raw;
  }, [currentFacts.raw]);
  useEffect(() => {
    if (isPalindrome === undefined || hasLetters === undefined) return;
    const was = previousPalindromeRef.current;
    previousPalindromeRef.current = isPalindrome;
    if (isPalindrome || !hasLetters) {
      const run = ++restoreLookupRef.current;
      // clearing after the commit keeps the effect free of synchronous state
      // updates; the render condition below already hides the offer
      void Promise.resolve().then(() => {
        if (restoreLookupRef.current !== run) return;
        setPalindromeRestore(null);
        setRestoreProblem(false);
      });
      return () => {
        restoreLookupRef.current += 1;
      };
    }
    if (was !== true) return;
    const run = ++restoreLookupRef.current;
    void versions.read(session.docId).then((read) => {
      if (restoreLookupRef.current !== run || read.corrupt) return;
      const match = [...read.state.entries]
        .reverse()
        .find(
          (entry) =>
            entry.palindromic === true && entry.text !== rawRef.current && !isSample(entry.text),
        );
      if (match) {
        setPalindromeRestore(match);
        setRestoreProblem(false);
      } else {
        setPalindromeRestore(null);
      }
    });
    return () => {
      restoreLookupRef.current += 1;
    };
  }, [isPalindrome, hasLetters, session.docId, versions]);

  const restoreReading = useCallback(
    async (text: string): Promise<ReplaceOutcome> => {
      if (!doc) return "failed";
      const outcome = await doc.replaceReading({ text });
      if (outcome === "replaced") editor?.commands.focus("end");
      return outcome;
    },
    [doc, editor],
  );

  const restorePalindrome = () => {
    if (!palindromeRestore || !doc) return;
    const text = palindromeRestore.text;
    setRestoreProblem(false);
    void (async () => {
      const outcome = await doc.replaceReading({ text });
      if (outcome === "failed" || outcome === "too_long") {
        setRestoreProblem(true);
        return;
      }
      setPalindromeRestore(null);
      editor?.commands.focus("end");
    })();
  };

  // the confirmation is tied to the text it was about, so editing hides it
  // without an effect
  const [saveFeedback, setSaveFeedback] = useState<{
    raw: string;
    status: SaveStatus;
  } | null>(null);
  const saveStatus: SaveStatus =
    saveFeedback && saveFeedback.raw === currentFacts.raw ? saveFeedback.status : "idle";
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showSaveStatus = useCallback(
    (status: SaveStatus) => {
      setSaveFeedback({ raw: currentFacts.raw, status });
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => setSaveFeedback(null), FEEDBACK_MS);
    },
    [currentFacts.raw],
  );
  const toggleFavorite = () => {
    const next = !snapshot.starred;
    void doc?.setFavorite(next).then((ok) => {
      if (ok && next) countEvent("favorite");
      showSaveStatus(!ok ? "unavailable" : next ? "favorited" : "unfavorited");
    });
  };
  // Everything saves itself; the shortcut answers the habit, writes the text
  // now and keeps this reading in the history.
  const saveShortcut = useCallback(() => {
    // it can fire while the document is empty, which must not index it
    if (!doc || !currentFacts.hasLetters) return;
    if (storage === null) {
      showSaveStatus("unavailable");
      return;
    }
    void doc.saveNow().then((kept) => {
      showSaveStatus(
        kept === "saved" || kept === "present"
          ? "saved"
          : kept === "skipped"
            ? "unavailable"
            : "savedNoVersion",
      );
    });
  }, [doc, currentFacts.hasLetters, showSaveStatus, storage]);

  const [historyOpen, setHistoryOpen] = useState(false);
  const historyRef = useRef<HTMLButtonElement>(null);
  const toggleHistory = useCallback(() => {
    setHistoryOpen((open) => !open);
    setHintVisible(false);
  }, []);
  const openHistory = useCallback(() => {
    setHistoryOpen(true);
    setHintVisible(false);
  }, []);

  useEffect(
    () => () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    },
    [],
  );

  useEffect(() => {
    if (!editor) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
      if (event.key.toLowerCase() !== "s") return;
      if (!editor.view.dom.contains(document.activeElement)) return;
      event.preventDefault();
      saveShortcut();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editor, saveShortcut]);

  const insertWord = useCallback(
    (word: string) => {
      if (!editor) return;
      editor.chain().insertWord(word).focus().run();
      countEvent("finder-insert");
    },
    [editor],
  );

  const onToggleMirror = useCallback(() => {
    if (!editor) return;
    editor.commands.toggleMirrorEditing();
  }, [editor]);

  // an ordinary edit, so Undo brings the blank page back
  const loadExample = () => {
    editor
      ?.chain()
      .setContent(textToDoc(sampleContent(lang)), { emitUpdate: true })
      .focus("end")
      .run();
  };

  const onUndo = useCallback(() => {
    editor?.chain().focus().undo().run();
  }, [editor]);
  const onRedo = useCallback(() => {
    editor?.chain().focus().redo().run();
  }, [editor]);

  // the one-time strip a fork left behind; cleared on dismiss or unmount
  const [forkNotice, setForkNotice] = useState(() => hasForkNotice(session.docId));
  useEffect(() => () => clearForkNotice(session.docId), [session.docId]);

  const hintId = useId();

  if (!editor || !doc) return null;
  const atRisk = storage === null || risk !== null || forkNotice;
  const onShared = () => void doc.captureNow("share");
  const { hasLetters: written, raw } = currentFacts;
  const blank = raw === "";
  // only a document that opened blank and has never been in the library: one
  // the user just emptied is not a new start
  const freshPage = challenge === null && !session.indexed && !written;
  // what the next letter will do, when that is not obvious
  const hint =
    insertMode === "paused"
      ? t("mode.hintPaused")
      : blank && currentFacts.mirrorEnabled
        ? t("mode.hintMirror")
        : null;
  const restoreOffer =
    palindromeRestore && isPalindrome === false && written
      ? {
          message: interpolate(t("palindromeRestore.message"), {
            time: formatClockTime(palindromeRestore.at, lang),
          }),
          // the strip above the sheet already explains a copy that failed
          failed: restoreProblem && risk === null,
          onRestore: restorePalindrome,
        }
      : null;

  return (
    <>
      {/* one row whose height never changes: the title field can appear in it
          without moving the sheet */}
      <div className="group/title flex min-h-[3.25rem] items-center gap-3">
        <label htmlFor="document-title" className="sr-only">
          {t("editor.titleAria")}
        </label>
        <input
          id="document-title"
          type="text"
          value={title}
          onChange={(event) => changeTitle(event.target.value)}
          onBlur={() => commitTitle()}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              event.currentTarget.blur();
            }
          }}
          placeholder={t("editor.titlePlaceholder")}
          // the negative margin pulls the text back by its padding and border,
          // so the title lines up with the sheet's edge while the hover/focus
          // outline still has room around it. A title being cleared stays until
          // the field is left.
          className={`-ml-[5px] min-w-0 flex-1 rounded-xl border border-transparent bg-transparent px-1 py-1 text-lg font-semibold text-ellipsis text-main outline-none transition placeholder:font-normal placeholder:text-muted hover:border-line focus:border-second focus:bg-white focus:ring-2 focus:ring-second md:text-xl max-md:min-h-11 ${
            written || title !== "" ? "" : "invisible focus:visible"
          }`}
        />
        <MirrorSwitch
          checked={currentFacts.mirrorEnabled}
          describedBy={hint === null ? undefined : hintId}
          onToggle={onToggleMirror}
        />
      </div>
      {challenge && challengeStatus && (
        <ChallengeBanner
          challenge={challenge.challenge}
          status={challengeStatus}
          counts={challenge.counts}
          streak={challengeProgress?.current ?? 0}
        />
      )}
      {storage === null ? (
        <WorkAtRisk raw={currentFacts.raw} kind="blocked" />
      ) : risk !== null ? (
        <WorkAtRisk raw={currentFacts.raw} kind={risk === "version" ? "version" : "failed"} />
      ) : forkNotice ? (
        <ForkNotice
          onDismiss={() => {
            clearForkNotice(session.docId);
            setForkNotice(false);
          }}
        />
      ) : null}
      <div
        data-sheet=""
        className={`relative grid flex-1 grid-cols-[minmax(0,1fr)] has-[.ProseMirror:focus]:ring-2 has-[.ProseMirror:focus]:ring-first/25 ${cardClass} ${
          finishing ? "finishing" : ""
        } ${challenge || atRisk ? "mt-3" : ""}`}
      >
        <MirrorArc editor={editor} floorId={hintId} />
        {/* positioned, so the text is painted over the arc */}
        <EditorContent editor={editor} className="relative col-start-1 row-start-1 grid min-w-0" />
        {blank && (
          <BlankPage example={challenge === null} onExample={loadExample}>
            {freshPage && onContinue && (
              <ContinueLast docId={session.docId} onContinue={onContinue} />
            )}
          </BlankPage>
        )}
        {hint !== null && (
          <p
            id={hintId}
            className="pointer-events-none absolute inset-x-0 bottom-3 px-5 text-sm leading-5 text-muted md:bottom-4 md:px-9 md:text-base"
          >
            {hint}
          </p>
        )}
      </div>
      <StatusBar
        facts={currentFacts}
        origin={window.location.origin}
        finderOpen={finder.open}
        onShowFinder={finder.show}
        triggerRef={finder.triggerRef}
        onToggleFavorite={toggleFavorite}
        favorite={snapshot.starred}
        saveStatus={saveStatus}
        favoriteDisabled={storage === null || !currentFacts.hasLetters}
        historyOpen={historyOpen}
        onToggleHistory={toggleHistory}
        historyTriggerRef={historyRef}
        onShared={onShared}
        canUndo={canUndo ?? false}
        canRedo={canRedo ?? false}
        onUndo={onUndo}
        onRedo={onRedo}
        restore={restoreOffer}
        shareLit={finishing}
      />

      {hintVisible && (
        <p
          role="status"
          className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-white px-4 py-2 text-sm text-main"
        >
          {t("versionHint.message")}
          <button
            type="button"
            onClick={openHistory}
            className="font-medium underline max-md:min-h-11"
          >
            {t("versionHint.open")}
          </button>
          <button
            type="button"
            onClick={() => setHintVisible(false)}
            className="font-medium underline max-md:min-h-11"
          >
            {t("versionHint.dismiss")}
          </button>
        </p>
      )}

      <HistoryDrawer
        key={historyOpen ? "open" : "closed"}
        docId={session.docId}
        open={historyOpen}
        onClose={() => {
          setHistoryOpen(false);
          historyRef.current?.focus();
        }}
        currentText={currentFacts.raw}
        revision={snapshot.versionRevision}
        onRestore={restoreReading}
      />

      <WordFinder
        open={finder.open}
        onClose={finder.close}
        onInsertWord={insertWord}
        insertMode={insertMode ?? DEFAULT_WORD_INSERT_MODE}
      />
    </>
  );
}
