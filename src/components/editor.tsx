import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RefObject } from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";

import { useAppEnvironment } from "@/components/app-environment-context";
import ChallengeBanner from "@/components/challenge-banner";
import HistoryDrawer from "@/components/history-drawer";
import { useI18n } from "@/hooks/use-i18n";
import { evaluateChallenge } from "@/lib/challenge";
import type { AttachedChallenge } from "@/lib/challenge";
import { challengeProgressFor } from "@/lib/challenge-progress";
import { EMPTY_FACTS, editorFacts } from "@/lib/editor-facts";
import { extensions, schema } from "@/lib/editor-schema";
import type { DocumentSession } from "@/lib/editor-session";
import { getUiLanguage, translate } from "@/lib/i18n";
import { dayKey } from "@/lib/local-day";
import { mirrorEnabled } from "@/lib/mirror-extension";
import { textToDoc } from "@/lib/share-link";
import type { VersionKind } from "@/lib/versions";
import { DEFAULT_WORD_INSERT_MODE, wordInsertMode } from "@/lib/word-insert";
import { useEditorPersistence } from "@/hooks/use-editor-persistence";
import { useVersionCapture } from "@/hooks/use-version-capture";
import ConflictNotice from "@/components/conflict-notice";
import { EditorLegend } from "@/components/legend";
import StatusBar from "@/components/status-bar";
import type { SaveStatus } from "@/components/status-bar";
import WordFinder from "@/components/word-finder";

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
  const { prefs, storage, backend, documents } = useAppEnvironment();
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

  const editor = useEditor({
    extensions: editorExtensions,
    content: session.content,
    autofocus: "end",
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

  // A primitive, so the banner only re-renders when the answer changes, not
  // on every keystroke the selector runs.
  const challengeStatus = useEditorState({
    editor,
    selector: ({ editor }) =>
      editor && challenge
        ? evaluateChallenge(challenge.challenge, editorFacts(editor.state).raw)
        : null,
  });

  const [challengeProgress, setChallengeProgress] = useState(() =>
    challengeProgressFor(storage).read(challenge?.today ?? dayKey(new Date())),
  );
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
    setChallengeProgress(result.progress);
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
  const [storageError, setStorageError] = useState(false);
  const onStorageProblem = useCallback(() => setStorageError(true), []);
  const { captureNow, saveVersion, revision } = useVersionCapture({
    docId: session.docId,
    facts: currentFacts,
    onCaptured,
    onFailed: onStorageProblem,
  });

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
      const ok = await documents.setStarred(session.docId, next);
      if (ok) setSaved(next);
      setSaveFeedback({
        raw: currentFacts.raw,
        status: ok ? (next ? (already ? "already" : "saved") : "removed") : "unavailable",
      });
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => setSaveFeedback(null), FEEDBACK_MS);
    },
    [documents, session.docId, saved, currentFacts.raw, currentFacts.hasLetters],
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
    editor?.commands.toggleMirrorEditing();
  }, [editor]);

  const onPersisted = useCallback(() => {
    setStorageError(false);
    onSaved();
  }, [onSaved]);
  const { conflict, resolveConflict } = useEditorPersistence(editor, {
    backend,
    storage,
    schema,
    docId: session.docId,
    getText,
    onSaved: onPersisted,
    onSaveError: onStorageProblem,
  });

  if (!editor) return null;

  return (
    <>
      {challenge && challengeStatus && (
        <ChallengeBanner
          challenge={challenge.challenge}
          status={challengeStatus}
          counts={challenge.counts}
          streak={challengeProgress.current}
        />
      )}
      <div
        className={`overflow-hidden rounded-xl bg-white shadow-[0_1px_3px_rgba(0,0,0,0.06),0_20px_50px_-20px_rgba(0,0,0,0.18)] ${
          challenge ? "mt-3 md:mt-4" : "mt-5 md:mt-8"
        }`}
      >
        {conflict && <ConflictNotice onResolve={resolveConflict} />}
        <EditorContent editor={editor} />
        {storageError && (
          <p
            role="alert"
            className="border-t border-amber-100 bg-amber-50 px-4 py-2 text-sm text-amber-900"
          >
            {t("save.failed")}
          </p>
        )}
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
        docId={session.docId}
        open={historyOpen}
        onClose={() => {
          setHistoryOpen(false);
          historyRef.current?.focus();
        }}
        currentText={currentFacts.raw}
        onSaveVersion={saveVersion}
        revision={revision}
        onRestore={(text) => {
          editor.commands.setContent(textToDoc(text));
          editor.commands.focus("end");
        }}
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
