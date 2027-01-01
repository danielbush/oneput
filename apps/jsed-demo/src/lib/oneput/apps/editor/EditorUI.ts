import type { AppActions, AppObject, Controller } from '@oneput/oneput';
import { OneputAction } from '@oneput/oneput/shared/actions/OneputAction.js';
import { OneputActionProvider } from '@oneput/oneput/shared/actions/OneputActionProvider.js';
import { Editor, jsedKeyBindings, NavCrumbs, type JsedDocument } from '@oneput/jsed';
import { Layout, type LayoutSettings } from '../../layout.js';
import { editorCommands } from '../../commands/editor/index.js';
import { implicitLineCommands, tagCommands } from '../tagPicker/commands.js';

/** The screen for editing one document. */
export class EditorUI implements AppObject {
  static create(ctl: Controller, { document }: { document: JsedDocument }) {
    return new EditorUI(ctl, Editor.create({ document, userInput: ctl.input }));
  }

  static createNull(ctl: Controller, { document }: { document: JsedDocument }) {
    return new EditorUI(ctl, Editor.createNull({ document, userInput: ctl.input }));
  }

  private navCrumbs: NavCrumbs;
  private unsubscribeEditor?: () => void;
  private unsubscribeMenuOpen?: () => void;
  private removeDestroyHandler?: () => void;

  constructor(
    private ctl: Controller,
    readonly editor: Editor
  ) {
    this.navCrumbs = NavCrumbs.create(editor.nav);
  }

  layout = {
    layout: (ctl: Controller, params: LayoutSettings) =>
      Layout.create(ctl, params, () => this.navCrumbs.getUI()),
    params: { menuTitle: 'Editing' } satisfies LayoutSettings
  };

  onStart = () => {
    // Destroying the controller does not call onExit.
    this.removeDestroyHandler = this.ctl.onDestroy(() => this.teardown());
    this.unsubscribeMenuOpen = this.ctl.events.on('menu-open-change', (open) => {
      this.editor.suspend(open);
    });
    this.subscribeEditor();
    this.editor.start();
    this.refresh();
    this.ctl.ui.invalidate();
    this.ctl.input.focus();
  };

  onSuspend = () => {
    this.unsubscribeEditor?.();
  };

  onResume = () => {
    this.subscribeEditor();
    // The input was reset for this screen; hand it back to any active cursor.
    this.editor.suspend(this.ctl.menu.isMenuOpen);
    this.refresh();
    this.ctl.ui.invalidate();
    this.ctl.input.focus();
  };

  onExit = () => this.teardown();

  actions = (): AppActions => ({
    ...OneputActionProvider.create(this.ctl).filter([OneputAction.FOCUS_INPUT]).getActions(),
    ...jsedKeyBindings(this.ctl, this.editor),
    ESCAPE: {
      action: () => {
        if (!this.editor.handleExit()) {
          this.editor.focusOps.cancelPaste();
        }
        // Leaving edit mode changes which shortcuts and rows apply.
        this.refresh();
      },
      binding: {
        bindings: ['Control+[', '$mod+[', 'Escape'],
        description: 'Progressively exit, or cancel a paste',
        when: { menuOpen: false }
      }
    },
    ...this.clipboardActions()
  });

  menu = () => ({
    id: 'EditDocument',
    focusBehaviour: 'last-action,first' as const,
    items: [
      ...implicitLineCommands(this.ctl, this.editor),
      ...editorCommands(this.ctl, this.editor),
      ...tagCommands(this.ctl, this.editor)
    ]
  });

  /** Clipboard shortcuts exist only while they can act, so native copy and paste still work. */
  private clipboardActions(): AppActions {
    const { focusOps } = this.editor;
    const actions: AppActions = {};
    const bind = (id: string, keys: string, description: string, run: () => boolean) => {
      actions[id] = {
        action: () => {
          run();
        },
        binding: { bindings: [keys], description, when: { menuOpen: false } }
      };
    };

    if (focusOps.canCut()) {
      bind('CUT', '$mod+x', 'Cut element at focus', () => focusOps.cut());
    }
    if (focusOps.canCopy()) {
      bind('COPY', '$mod+c', 'Copy element at focus', () => focusOps.copy());
    }
    if (focusOps.canPaste()) {
      bind('PASTE_BEFORE', '$mod+v b', 'Paste element before', () => focusOps.pasteBefore());
      bind('PASTE_AFTER', '$mod+v a', 'Paste element after', () => focusOps.pasteAfter());
      bind('PASTE_WITHIN', '$mod+v i', 'Paste element within', () => focusOps.pasteAppend());
    }

    return actions;
  }

  /** Release the editor once, on exit or when the controller is destroyed. */
  private teardown() {
    if (!this.removeDestroyHandler) return;
    this.removeDestroyHandler();
    this.removeDestroyHandler = undefined;
    this.unsubscribeEditor?.();
    this.unsubscribeMenuOpen?.();
    this.editor.destroy();
  }

  private subscribeEditor() {
    this.unsubscribeEditor = this.editor.eventsEmitter.subscribe({
      onError: (err) => {
        this.ctl.notify(`There was an error editing the document: ${err.type}`);
      },
      onFocusChange: () => {
        this.refresh();
        // The nav crumbs follow FOCUS.
        this.ctl.ui.invalidate();
      },
      onCursorChange: () => this.refresh(),
      onTextChange: () => this.refresh(),
      onElementChange: () => this.refresh(),
      onReadOnlyChange: () => this.refresh(),
      onClipboardChange: () => this.refresh()
    });
  }

  /** Re-read the shortcuts and menu rows from the editor. */
  private refresh() {
    this.ctl.app.invalidate();
    this.ctl.menu.invalidate();
  }
}
