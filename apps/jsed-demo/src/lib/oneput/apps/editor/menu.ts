import type { Controller, MenuItem } from '@oneput/oneput';
import { stdMenuItem } from '@oneput/oneput/shared/ui/menuItems/stdMenuItem.js';
import type { Editor } from '@oneput/jsed';
import { editorCommands } from '../../commands/editor/index.js';

/** The menu rows for the editor commands that can run now. */
export function editorMenuRows(ctl: Controller, editor: Editor): MenuItem[] {
  return editorCommands
    .filter((command) => command.canRun(editor))
    .map((command) =>
      stdMenuItem({
        id: command.id,
        textContent: command.text,
        left: (b) => [b.icon(command.icon)],
        closeMenuOnAction: command.closeMenuOnAction,
        action: () => command.run(ctl, editor)
      })
    );
}
