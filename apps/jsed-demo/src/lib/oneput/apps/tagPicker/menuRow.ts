import type { Controller, MenuItem } from '@oneput/oneput';
import { stdMenuItem } from '@oneput/oneput/shared/ui/menuItems/stdMenuItem.js';
import type { Editor } from '@oneput/jsed';
import { convertImplicitLine, tagCommands, type TagCommand } from './commands.js';
import { TagPicker } from './tagPicker.js';

/** A menu row that opens a {@link TagPicker} for `command`. */
function toMenuRow(ctl: Controller, editor: Editor, command: TagCommand): MenuItem {
  return stdMenuItem({
    id: command.id,
    textContent: command.rowText(editor),
    left: (b) => [b.icon(command.icon)],
    action: () => {
      const focus = editor.nav.getFocus();
      const cursor = editor.getCursor();
      const canApply = () =>
        editor.nav.getFocus() === focus && editor.getCursor() === cursor && command.canRun(editor);
      const choices = command.options(editor).map((option) => ({
        id: option.id,
        label: option.label,
        apply: () => command.apply(editor, option)
      }));
      ctl.app.run(TagPicker.create(ctl, { title: command.title, choices, canApply }));
    }
  });
}

const toMenuRows = (ctl: Controller, editor: Editor, commands: readonly TagCommand[]) =>
  commands
    .filter((command) => command.canRun(editor))
    .map((command) => toMenuRow(ctl, editor, command));

/** The row pinned above the others while FOCUS is on an IMPLICIT_LINE. */
export function implicitLineMenuRows(ctl: Controller, editor: Editor): MenuItem[] {
  return toMenuRows(ctl, editor, [convertImplicitLine]);
}

/** The menu rows for the tag commands that can run now. */
export function tagPickerMenuRows(ctl: Controller, editor: Editor): MenuItem[] {
  return toMenuRows(ctl, editor, tagCommands);
}
