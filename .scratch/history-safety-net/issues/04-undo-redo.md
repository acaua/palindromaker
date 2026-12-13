# 04 Visible undo/redo

Status: ready-for-human

- `StatusBar` props `canUndo`, `canRedo`, `onUndo`, `onRedo`; two 44px icon buttons left of the History clock, `aria-keyshortcuts`, titles that mark the session scope.
- Editor selectors use `undoDepth`/`redoDepth` from `@tiptap/pm/history`, primitive so keystrokes do not re-render the footer unnecessarily.
- Buttons refocus the editor after acting.
- Footer screenshot check at 375/768.

## Comments

Implemented with ADR-0010; see the unit and e2e tests named in the issue.
