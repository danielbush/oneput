import type { AppActions, Controller } from '@oneput/oneput';
import type { Editor } from '../../editor/Editor.js';
import { JsedAction } from './JsedAction.js';

/**
 * Pure editor keybindings for a Oneput app: navigation, selection, editing,
 * undo/redo, and copy-empty. Never pushes screens or exits the app stack.
 *
 * Some shortcuts depend on the mode, so re-read these when editing starts or stops.
 */
export function jsedKeyBindings(ctl: Controller, editor: Editor): AppActions {
  const navigation: AppActions = {
    [JsedAction.DOWN]: {
      action: () => {
        editor.moveDown();
      },
      binding: {
        bindings: ['$mod+j', 'ArrowDown'],
        description: 'Navigate to next sibling',
        when: { menuOpen: false }
      }
    },
    [JsedAction.UP]: {
      action: () => {
        editor.moveUp();
      },
      binding: {
        bindings: ['$mod+k', 'ArrowUp'],
        description: 'Navigate to previous sibling',
        when: { menuOpen: false }
      }
    },
    [JsedAction.NEXT]: {
      action: () => {
        editor.moveNext();
      },
      binding: {
        bindings: ['$mod+l'],
        description: 'Move to next token or element'
      }
    },
    [JsedAction.PREVIOUS]: {
      action: () => {
        editor.movePrevious();
      },
      binding: {
        bindings: ['$mod+h'],
        description: 'Move to previous token or element'
      }
    },
    [JsedAction.RIGHT_ARROW]: {
      action: () => {
        editor.moveNext();
      },
      binding: {
        bindings: ['ArrowRight'],
        description: 'Move to next token or element',
        when: { menuOpen: false }
      }
    },
    [JsedAction.LEFT_ARROW]: {
      action: () => {
        editor.movePrevious();
      },
      binding: {
        bindings: ['ArrowLeft'],
        description: 'Move to previous token or element',
        when: { menuOpen: false }
      }
    },
    [JsedAction.REVEAL]: {
      action: () => {
        editor.scrollActiveTargetIntoView();
      },
      binding: {
        bindings: ['$mod+m'],
        description: 'Center the active token or reveal the focused element'
      }
    }
  };

  if (editor.readOnly) {
    return navigation;
  }

  return {
    ...navigation,
    [JsedAction.EXTEND_NEXT]: {
      action: () => {
        editor.extendNext();
      },
      binding: {
        bindings: ['Shift+$mod+l'],
        description: 'Extend selection to next LINE_SIBLING'
      }
    },
    [JsedAction.EXTEND_PREVIOUS]: {
      action: () => {
        editor.extendPrevious();
      },
      binding: {
        bindings: ['Shift+$mod+h'],
        description: 'Extend selection to previous LINE_SIBLING'
      }
    },
    [JsedAction.EXTEND_RIGHT_ARROW]: {
      action: () => {
        editor.extendNext();
      },
      binding: {
        bindings: ['Shift+ArrowRight'],
        description: 'Extend selection to next LINE_SIBLING',
        when: { menuOpen: false }
      }
    },
    [JsedAction.EXTEND_LEFT_ARROW]: {
      action: () => {
        editor.extendPrevious();
      },
      binding: {
        bindings: ['Shift+ArrowLeft'],
        description: 'Extend selection to previous LINE_SIBLING',
        when: { menuOpen: false }
      }
    },
    [JsedAction.ENTER]: {
      action: () => {
        editor.handleEnter().mapErr((err) => {
          switch (err.type) {
            case 'no-token-under-focus':
              ctl.notify('No token under focus', { duration: 3000 });
              break;
          }
        });
      },
      binding: {
        bindings: ['Enter'],
        description: 'Edit first editable token',
        when: { menuOpen: false }
      }
    },
    [JsedAction.DELETE]: {
      action: (_ctl, context) => {
        editor.handleDelete(context?.source === 'keyboard' ? context.event : undefined);
      },
      binding: {
        bindings: ['Backspace'],
        description: 'Delete characters',
        when: { menuOpen: false },
        preventDefault: false
      }
    },
    [JsedAction.TOGGLE_SELECT]: {
      action: () => {
        ctl.input.toggleSelect();
      },
      binding: {
        bindings: ['$mod+e'],
        description: 'Toggle input element cursor state'
      }
    },
    [JsedAction.UNDO]: {
      action: () => {
        editor.undo();
        ctl.menu.invalidate();
      },
      binding: {
        bindings: ['$mod+z'],
        description: 'Undo'
      }
    },
    [JsedAction.REDO]: {
      action: () => {
        editor.redo();
        ctl.menu.invalidate();
      },
      binding: {
        bindings: ['Shift+$mod+z'],
        description: 'Redo'
      }
    },
    // Control+c is copy on Windows and Linux, so no Control+c prefix while editing.
    ...(editor.isEditing() ? {} : copyEmpty(editor))
  };
}

function copyEmpty(editor: Editor): AppActions {
  return {
    [JsedAction.COPY_EMPTY_PREVIOUS]: {
      action: () => {
        editor.focusOps.copyEmptyPrevious();
      },
      binding: {
        bindings: ['Control+c b'],
        description: 'Copy to empty element before focus'
      }
    },
    [JsedAction.COPY_EMPTY_NEXT]: {
      action: () => {
        editor.focusOps.copyEmptyNext();
      },
      binding: {
        bindings: ['Control+c a'],
        description: 'Copy to empty element after focus'
      }
    }
  };
}
