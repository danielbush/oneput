import type { Controller } from '@oneput/oneput';
import type { Editor } from '@oneput/jsed';
import { icons } from '../../shared/icons.js';
import type { EditorCommand } from './EditorCommand.js';

export type { EditorCommand } from './EditorCommand.js';

/** A command after which the menu closes; an open menu suspends the editor. */
const closing = (command: Omit<EditorCommand, 'closeMenuOnAction'>): EditorCommand => ({
  ...command,
  closeMenuOnAction: true
});

const paste = (
  id: string,
  text: string,
  icon: string,
  canRun: (editor: Editor) => boolean,
  run: (editor: Editor) => boolean
): EditorCommand =>
  closing({
    id,
    text,
    icon,
    canRun,
    run: (ctl, editor) => {
      if (!run(editor)) {
        ctl.notify('Could not paste here', { duration: 3000 });
      }
    }
  });

/** Delete the focused element, if it is still the one the user confirmed. */
async function confirmDelete(ctl: Controller, editor: Editor) {
  const target = editor.nav.getFocus();
  const canDeleteTarget = () => editor.nav.getFocus() === target && editor.focusOps.canDelete();
  const refuse = () => ctl.notify('Could not delete element', { duration: 3000 });
  if (!canDeleteTarget()) {
    refuse();
    return;
  }
  if (!(await ctl.confirm({ message: 'Delete element?' }).userChooses())) return;
  if (!canDeleteTarget()) {
    refuse();
    return;
  }
  editor.focusOps.delete();
  ctl.menu.closeMenu();
}

/** Commands for editing, removing and moving elements, in menu order. */
export const editorCommands: readonly EditorCommand[] = [
  closing({
    id: 'EDIT_TEXT',
    text: 'Edit text',
    icon: icons.Pencil,
    canRun: (editor) => !editor.isEditing() && !editor.readOnly,
    run: (ctl, editor) => {
      editor.handleEnter().mapErr((err) => {
        if (err.type === 'no-token-under-focus') {
          ctl.notify('No token under focus', { duration: 3000 });
        }
      });
    }
  }),
  closing({
    id: 'STOP_EDITING',
    text: 'Stop editing',
    icon: icons.PencilOff,
    canRun: (editor) => editor.isEditing(),
    run: (_ctl, editor) => {
      editor.handleExit({ softExit: false });
    }
  }),
  closing({
    id: 'UNWRAP',
    text: 'Unwrap element',
    icon: icons.CodeXml,
    canRun: (editor) => editor.focusOps.canUnwrap(),
    run: (_ctl, editor) => {
      editor.focusOps.unwrap();
    }
  }),
  {
    id: 'DELETE',
    text: 'Delete element...',
    icon: icons.X,
    // The menu stays open to show the confirmation.
    canRun: (editor) => editor.focusOps.canDelete(),
    run: confirmDelete
  },
  closing({
    id: 'CUT',
    text: 'Cut',
    icon: icons.Scissors,
    canRun: (editor) => editor.focusOps.canCut(),
    run: (_ctl, editor) => {
      editor.focusOps.cut();
    }
  }),
  closing({
    id: 'COPY',
    text: 'Copy',
    icon: icons.Copy,
    canRun: (editor) => editor.focusOps.canCopy(),
    run: (_ctl, editor) => {
      editor.focusOps.copy();
    }
  }),
  paste(
    'PASTE_BEFORE',
    'Paste before',
    icons.ArrowLeftToLine,
    (editor) => editor.focusOps.canPaste(),
    (editor) => editor.focusOps.pasteBefore()
  ),
  paste(
    'PASTE_AFTER',
    'Paste after',
    icons.ArrowRightToLine,
    (editor) => editor.focusOps.canPaste(),
    (editor) => editor.focusOps.pasteAfter()
  ),
  paste(
    'PASTE_WITHIN',
    'Paste within',
    icons.ArrowDownToLine,
    (editor) => editor.focusOps.canPaste(),
    (editor) => editor.focusOps.pasteAppend()
  ),
  closing({
    id: 'CANCEL_PASTE',
    text: 'Cancel paste',
    icon: icons.CircleX,
    canRun: (editor) => editor.focusOps.canPaste(),
    run: (_ctl, editor) => {
      editor.focusOps.cancelPaste();
    }
  }),
  closing({
    id: 'CUT',
    text: 'Cut',
    icon: icons.Scissors,
    canRun: (editor) => editor.cursorOps.canCut(),
    run: (_ctl, editor) => {
      editor.cursorOps.cut();
    }
  }),
  closing({
    id: 'COPY',
    text: 'Copy',
    icon: icons.Copy,
    canRun: (editor) => editor.cursorOps.canCopy(),
    run: (_ctl, editor) => {
      editor.cursorOps.copy();
    }
  }),
  paste(
    'PASTE_BEFORE',
    'Paste before',
    icons.ArrowLeftToLine,
    (editor) => editor.cursorOps.canPaste(),
    (editor) => editor.cursorOps.pasteBefore()
  ),
  paste(
    'PASTE_AFTER',
    'Paste after',
    icons.ArrowRightToLine,
    (editor) => editor.cursorOps.canPaste(),
    (editor) => editor.cursorOps.pasteAfter()
  ),
  paste(
    'PASTE_OVER',
    'Paste over',
    icons.ArrowDownToLine,
    (editor) => editor.cursorOps.canPaste(),
    (editor) => editor.cursorOps.pasteOver()
  ),
  closing({
    id: 'CANCEL_PASTE',
    text: 'Cancel paste',
    icon: icons.CircleX,
    canRun: (editor) => editor.cursorOps.canPaste(),
    run: (_ctl, editor) => {
      editor.cursorOps.cancelPaste();
    }
  })
];
