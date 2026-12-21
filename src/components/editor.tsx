import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RefObject } from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { redoDepth, undoDepth } from "@tiptap/pm/history";

import { useAppEnvironment } from "@/components/app-environment-context";
import ChallengeBanner from "@/components/challenge-banner";
import ContinueLast from "@/components/continue-last";
import ForkNotice from "@/components/fork-notice";
import HistoryDrawer from "@/components/history-drawer";
import PalindromeRestoreStrip from "@/components/palindrome-restore-strip";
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
import { getUiLanguage, translate } from "@/lib/i18n";
import { mirrorEnabled } from "@/lib/mirror-extension";
import { NO_HIGHLIGHTS, highlightsIn } from "@/lib/palindrome-extension";
import { isSample, sampleContent } from "@/lib/sample";
import { textToDoc } from "@/lib/share-link";
import type { Version, VersionKind } from "@/lib/versions";
import { DEFAULT_WORD_INSERT_MODE, wordInsertMode } from "@/lib/word-insert";
import { editorDocumentAdapter, useDocumentSession } from "@/hooks/use-document-session";
import { EditorLegend } from "@/components/legend";
import { buttonClass, raisedCardClass, taglineClass } from "@/components/ui";
import ShareMenu from "@/components/share-menu";
import StatusBar from "@/components/status-bar";
import type { SaveStatus } from "@/components/status-bar";
import WordFinder from "@/components/word-finder";
import WritingMode from "@/components/writing-mode";
import WorkAtRisk from "@/components/work-at-risk";

export interface FinderHandle {
  open: boolean;
  toggle: () => void;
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
        class: [
          "min-h-32 p-6 pb-5 outline-none md:min-h-40 md:p-10 md:pb-8",
          "font-mono text-base leading-7 tracking-wide text-gray-900",
          "md:text-xl md:leading-10",
        ].join(" "),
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

  // which colors are on screen, for the legend
  const highlights = useEditorState({
    editor,
    selector: ({ editor }) => (editor ? highlightsIn(editor.state) : NO_HIGHLIGHTS),
  });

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
      // updates; the render condition below already hides the strip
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

  const restoreFromStrip = () => {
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

  // the star is the document's "saved" state; the confirmation is tied to the
  // text it was about, so editing hides it without an effect
  const [saveFeedback, setSaveFeedback] = useState<{
    raw: string;
    status: SaveStatus;
  } | null>(null);
  const saveStatus: SaveStatus =
    saveFeedback && saveFeedback.raw === currentFacts.raw ? saveFeedback.status : "idle";
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const setStarred = useCallback(
    async (next: boolean) => {
      // the shortcut can fire while the document is empty; it must not index it
      if (!doc || !currentFacts.hasLetters) return;
      const outcome = await doc.setSaved(next);
      if (next && outcome.status === "saved" && !outcome.alreadyStarred) countEvent("save");
      const status: SaveStatus =
        outcome.status === "unavailable"
          ? "unavailable"
          : outcome.status === "removed"
            ? "removed"
            : outcome.kept === "saved"
              ? "saved"
              : outcome.kept === "present" || outcome.alreadyStarred
                ? "already"
                : "savedNoVersion";
      setSaveFeedback({ raw: currentFacts.raw, status });
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => setSaveFeedback(null), FEEDBACK_MS);
    },
    [doc, currentFacts.raw, currentFacts.hasLetters],
  );
  // The button is the collection toggle; the shortcut only ever saves, so a
  // stray ⌘/Ctrl+S can never remove a document from the library.
  const toggleSaved = useCallback(() => {
    void setStarred(!snapshot.starred);
  }, [setStarred, snapshot.starred]);
  const saveShortcut = useCallback(() => {
    void setStarred(true);
  }, [setStarred]);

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

  if (!editor || !doc) return null;
  const onShared = () => void doc.captureNow("share");
  // only a document that opened blank and has never been in the library: one
  // the user just emptied is not a new start
  const freshPage = challenge === null && !session.indexed && !currentFacts.hasLetters;
  const showTagline = snapshot.savedTitle.trim() === "";

  return (
    <>
      {showTagline && <p className={taglineClass}>{t("app.tagline")}</p>}
      <div className={showTagline ? "mt-3" : "mt-1"}>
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
          // so the title lines up with the tagline and the card edge while the
          // hover/focus outline still has room around it
          className="-mx-[5px] w-[calc(100%+10px)] rounded-lg border border-transparent bg-transparent px-1 py-1 text-lg font-semibold text-gray-900 outline-none transition placeholder:font-normal placeholder:text-gray-500 hover:border-gray-200 focus:border-violet-400 focus:bg-white focus:ring-2 focus:ring-violet-500 md:text-xl max-md:min-h-11"
        />
      </div>
      {challenge && challengeStatus && (
        <ChallengeBanner
          challenge={challenge.challenge}
          status={challengeStatus}
          counts={challenge.counts}
          streak={challengeProgress?.current ?? 0}
          share={
            currentFacts.shareable ? (
              <ShareMenu
                facts={currentFacts}
                origin={window.location.origin}
                onShared={onShared}
                label={t("share.title")}
                variant="primary"
              />
            ) : null
          }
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
      ) : palindromeRestore && isPalindrome === false && hasLetters === true ? (
        <PalindromeRestoreStrip
          at={palindromeRestore.at}
          failed={restoreProblem}
          onRestore={restoreFromStrip}
          onDismiss={() => {
            restoreLookupRef.current += 1;
            setPalindromeRestore(null);
            setRestoreProblem(false);
          }}
        />
      ) : null}
      <div
        className={`overflow-hidden ${raisedCardClass} ${
          challenge ? "mt-3 md:mt-4" : "mt-5 md:mt-8"
        }`}
      >
        <WritingMode
          mirror={currentFacts.mirrorEnabled}
          insertMode={insertMode ?? DEFAULT_WORD_INSERT_MODE}
          onChange={onToggleMirror}
        />
        <EditorContent editor={editor} />
        <StatusBar
          facts={currentFacts}
          origin={window.location.origin}
          finderOpen={finder.open}
          onToggleFinder={finder.toggle}
          triggerRef={finder.triggerRef}
          onSave={toggleSaved}
          saved={snapshot.starred}
          saveStatus={saveStatus}
          saveDisabled={storage === null || !currentFacts.hasLetters}
          historyOpen={historyOpen}
          onToggleHistory={toggleHistory}
          historyTriggerRef={historyRef}
          onShared={onShared}
          canUndo={canUndo ?? false}
          canRedo={canRedo ?? false}
          onUndo={onUndo}
          onRedo={onRedo}
        />
      </div>

      {/* below the card, so they can leave without moving the text */}
      {freshPage && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {onContinue && <ContinueLast docId={session.docId} onContinue={onContinue} />}
          <button
            type="button"
            onClick={loadExample}
            className={buttonClass({ variant: "secondary" })}
          >
            {t("example.try")}
          </button>
        </div>
      )}

      {hintVisible && (
        <p
          role="status"
          className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-violet-50 px-3 py-2 text-sm text-violet-900"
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
        onSaveVersion={doc.saveVersion}
        revision={snapshot.versionRevision}
        onRestore={restoreReading}
      />

      <EditorLegend show={highlights ?? NO_HIGHLIGHTS} />
      <WordFinder
        open={finder.open}
        onClose={finder.close}
        onInsertWord={insertWord}
        insertMode={insertMode ?? DEFAULT_WORD_INSERT_MODE}
      />
    </>
  );
}
