import type { Controller } from '@oneput/oneput';
import { stdMenuItem } from '@oneput/oneput/shared/ui/menuItems/stdMenuItem.js';
import type { Editor } from '@oneput/jsed';
import { icons } from '../../shared/icons.js';

/** Menu rows for editing, removing and moving elements. */
export function editorCommands(ctl: Controller, editor: Editor) {
  const { focusOps } = editor;
  const command = (id: string, text: string, icon: string, action: () => void) =>
    stdMenuItem({
      id,
      textContent: text,
      left: (b) => [b.icon(icon)],
      // An open menu suspends the editor; closing it hands input back.
      closeMenuOnAction: true,
      action
    });
  const paste = (run: () => boolean) => () => {
    if (!run()) {
      ctl.notify('Could not paste here', { duration: 3000 });
    }
  };
  const canPaste = focusOps.canPaste();

  return [
    !editor.isEditing() &&
      !editor.readOnly &&
      command('EDIT_TEXT', 'Edit text', icons.Pencil, () => {
        editor.handleEnter().mapErr((err) => {
          if (err.type === 'no-token-under-focus') {
            ctl.notify('No token under focus', { duration: 3000 });
          }
        });
      }),
    editor.isEditing() &&
      command('STOP_EDITING', 'Stop editing', icons.PencilOff, () => {
        editor.handleExit({ softExit: false });
      }),
    focusOps.canUnwrap() &&
      command('UNWRAP', 'Unwrap element', icons.CodeXml, () => {
        focusOps.unwrap();
      }),
    focusOps.canDelete() &&
      stdMenuItem({
        id: 'DELETE',
        textContent: 'Delete element...',
        left: (b) => [b.icon(icons.X)],
        action: async () => {
          const target = editor.nav.getFocus();
          const canDeleteTarget = () => editor.nav.getFocus() === target && focusOps.canDelete();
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
          focusOps.delete();
          ctl.menu.closeMenu();
        }
      }),
    focusOps.canCut() && command('CUT', 'Cut', icons.Scissors, () => focusOps.cut()),
    focusOps.canCopy() && command('COPY', 'Copy', icons.Copy, () => focusOps.copy()),
    canPaste &&
      command(
        'PASTE_BEFORE',
        'Paste before',
        icons.ArrowLeftToLine,
        paste(() => focusOps.pasteBefore())
      ),
    canPaste &&
      command(
        'PASTE_AFTER',
        'Paste after',
        icons.ArrowRightToLine,
        paste(() => focusOps.pasteAfter())
      ),
    canPaste &&
      command(
        'PASTE_WITHIN',
        'Paste within',
        icons.ArrowDownToLine,
        paste(() => focusOps.pasteAppend())
      ),
    canPaste && command('CANCEL_PASTE', 'Cancel paste', icons.CircleX, () => focusOps.cancelPaste())
  ];
}
