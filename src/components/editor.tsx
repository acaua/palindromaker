import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RefObject } from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { redoDepth, undoDepth } from "@tiptap/pm/history";

import { useAppEnvironment } from "@/components/app-environment-context";
import ChallengeBanner from "@/components/challenge-banner";
import ConflictRecovery from "@/components/conflict-recovery";
import HistoryDrawer from "@/components/history-drawer";
import PalindromeRestoreStrip from "@/components/palindrome-restore-strip";
import { useI18n } from "@/hooks/use-i18n";
import { evaluateChallenge } from "@/lib/challenge";
import type { AttachedChallenge } from "@/lib/challenge";
import { challengeProgressFor } from "@/lib/challenge-progress";
import type { ChallengeProgress } from "@/lib/challenge-progress";
import { clearConflictCopy, readConflictCopy } from "@/lib/conflict-recovery";
import { EMPTY_FACTS, editorFacts } from "@/lib/editor-facts";
import { captureError } from "@/lib/error-reporting";
import { extensions, schema } from "@/lib/editor-schema";
import type { DocumentSession } from "@/lib/editor-session";
import { getUiLanguage, translate } from "@/lib/i18n";
import { mirrorEnabled } from "@/lib/mirror-extension";
import { textToDoc } from "@/lib/share-link";
import type { Version, VersionKind } from "@/lib/versions";
import { DEFAULT_WORD_INSERT_MODE, wordInsertMode } from "@/lib/word-insert";
import { useEditorPersistence } from "@/hooks/use-editor-persistence";
import { useVersionCapture } from "@/hooks/use-version-capture";
import type { CaptureOutcome } from "@/hooks/use-version-capture";
import ConflictNotice from "@/components/conflict-notice";
import { EditorLegend } from "@/components/legend";
import { raisedCardClass } from "@/components/ui";
import StatusBar from "@/components/status-bar";
import type { SaveStatus } from "@/components/status-bar";
import WordFinder from "@/components/word-finder";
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
}: {
  session: DocumentSession;
  finder: FinderHandle;
  // null when the document was not opened from the daily challenge
  challenge?: AttachedChallenge | null;
}) {
  const { prefs, storage, backend, documents, versions } = useAppEnvironment();
  const { t } = useI18n();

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
    setStoredChallengeProgress({ day: challenge.today, progress: result.progress });
  }, [challenge, challengeStatus, storage]);

  const getText = useCallback(() => (editor ? editorFacts(editor.state).raw : ""), [editor]);
  const onSaved = useCallback(() => {
    if (!editor) return;
    const value = editorFacts(editor.state);
    documents.updateFromEditor(session.docId, {
      text: value.raw,
      isPalindrome: value.isPalindrome,
    });
  }, [documents, editor, session.docId]);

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
  const [conflictCopy, setConflictCopy] = useState(() => readConflictCopy(storage, session.docId));
  useEffect(() => {
    if (storage === null) captureError(new Error("Site storage is unavailable"), "storage");
  }, [storage]);
  const { captureNow, saveVersion, pinCurrent, revision } = useVersionCapture({
    docId: session.docId,
    facts: currentFacts,
    baseline: session.indexed,
    onCaptured,
    onFailed: onVersionProblem,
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
        .find((entry) => entry.palindromic === true && entry.text !== rawRef.current);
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

  const restoreText = useCallback(
    (text: string) => {
      editor?.commands.setContent(textToDoc(text));
      editor?.commands.focus("end");
    },
    [editor],
  );

  const restoreFromStrip = () => {
    if (!palindromeRestore) return;
    const text = palindromeRestore.text;
    setRestoreProblem(false);
    void (async () => {
      const outcome = await saveVersion();
      if (outcome === "failed" || outcome === "too_long") {
        setRestoreProblem(true);
        return;
      }
      setPalindromeRestore(null);
      restoreText(text);
    })();
  };

  // the star is the document's "saved" state; the confirmation is tied to the
  // text it was about, so editing hides it without an effect
  const [saved, setSaved] = useState(session.starred);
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
      if (!currentFacts.hasLetters) return;
      const already = saved;
      // The star lands first: it is the user's action and the cheap write. The
      // pinned snapshot follows, so a navigation right after the click cannot
      // leave the document unsaved; a pin that cannot land still saves the
      // document and raises the storage warning.
      const ok = await documents.setStarred(session.docId, next);
      if (ok) setSaved(next);
      let kept: CaptureOutcome = "skipped";
      if (next && ok) kept = await pinCurrent();
      if (next && (kept === "failed" || kept === "too_long")) onVersionProblem();
      const status: SaveStatus = !ok
        ? "unavailable"
        : !next
          ? "removed"
          : kept === "saved"
            ? "saved"
            : kept === "present" || already
              ? "already"
              : "savedNoVersion";
      setSaveFeedback({ raw: currentFacts.raw, status });
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => setSaveFeedback(null), FEEDBACK_MS);
    },
    [
      documents,
      session.docId,
      saved,
      currentFacts.raw,
      currentFacts.hasLetters,
      pinCurrent,
      onVersionProblem,
    ],
  );
  // The button is the collection toggle; the shortcut only ever saves, so a
  // stray ⌘/Ctrl+S can never remove a document from the library.
  const toggleSaved = useCallback(() => {
    void setStarred(!saved);
  }, [setStarred, saved]);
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
      editor?.chain().insertWord(word).focus().run();
    },
    [editor],
  );

  const onToggleMirror = useCallback(() => {
    if (!editor) return;
    editor.commands.toggleMirrorEditing();
  }, [editor]);

  const onUndo = useCallback(() => {
    editor?.chain().focus().undo().run();
  }, [editor]);
  const onRedo = useCallback(() => {
    editor?.chain().focus().redo().run();
  }, [editor]);

  // Recovering replaces the editor with the text this tab lost. The reading
  // that is on screen now is recorded first, so neither side disappears.
  const recoverConflict = useCallback(() => {
    if (!conflictCopy) return;
    void (async () => {
      await captureNow("manual");
      editor?.commands.setContent(conflictCopy.doc);
      editor?.commands.focus("end");
      clearConflictCopy(storage, session.docId);
      setConflictCopy(null);
    })();
  }, [conflictCopy, captureNow, editor, storage, session.docId]);

  const discardConflict = useCallback(() => {
    clearConflictCopy(storage, session.docId);
    setConflictCopy(null);
  }, [storage, session.docId]);

  const onPersisted = useCallback(() => {
    setRisk(null);
    onSaved();
  }, [onSaved]);
  const { conflict, resolveConflict } = useEditorPersistence(editor, {
    backend,
    storage,
    schema,
    docId: session.docId,
    revision: session.revision,
    getText,
    onSaved: onPersisted,
    onSaveError: onSaveProblem,
  });

  if (!editor) return null;

  return (
    <>
      {challenge && challengeStatus && (
        <ChallengeBanner
          challenge={challenge.challenge}
          status={challengeStatus}
          counts={challenge.counts}
          streak={challengeProgress?.current ?? 0}
        />
      )}
      {conflictCopy ? (
        <ConflictRecovery
          at={conflictCopy.at}
          onRecover={recoverConflict}
          onDiscard={discardConflict}
        />
      ) : storage === null ? (
        <WorkAtRisk raw={currentFacts.raw} kind="blocked" />
      ) : risk !== null ? (
        <WorkAtRisk raw={currentFacts.raw} kind={risk === "version" ? "version" : "failed"} />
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
        {conflict && <ConflictNotice onResolve={resolveConflict} />}
        <EditorContent editor={editor} />
        <StatusBar
          facts={currentFacts}
          origin={window.location.origin}
          onToggleMirror={onToggleMirror}
          finderOpen={finder.open}
          onToggleFinder={finder.toggle}
          triggerRef={finder.triggerRef}
          onSave={toggleSaved}
          saved={saved}
          saveStatus={saveStatus}
          saveDisabled={storage === null || !currentFacts.hasLetters}
          historyOpen={historyOpen}
          onToggleHistory={toggleHistory}
          historyTriggerRef={historyRef}
          onShared={() => void captureNow("share")}
          canUndo={canUndo ?? false}
          canRedo={canRedo ?? false}
          onUndo={onUndo}
          onRedo={onRedo}
        />
      </div>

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
        onSaveVersion={saveVersion}
        revision={revision}
        onRestore={restoreText}
      />

      <EditorLegend />
      <WordFinder
        open={finder.open}
        onClose={finder.close}
        onInsertWord={insertWord}
        insertMode={insertMode ?? DEFAULT_WORD_INSERT_MODE}
      />
    </>
  );
}
