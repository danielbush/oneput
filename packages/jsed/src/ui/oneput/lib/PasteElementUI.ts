import type { Controller, AppObject, Menu } from '@oneput/oneput';
import { stdMenuItem } from '@oneput/oneput/shared/ui/menuItems/stdMenuItem.js';
import type { OneputActionProvider } from '@oneput/oneput/shared/actions/OneputActionProvider.js';
import type { Editor } from '../../../editor/Editor.js';
import { JsedAction } from '../JsedAction.js';
import type { JsedActionProvider } from '../JsedActionProvider.js';
import { icons } from './icons.js';
import type { JsedLayoutParams } from './JsedUILayout.js';

export class PasteElementUI implements AppObject {
  static create(
    ctl: Controller,
    editor: Editor,
    {
      provider,
      cut,
      oneputProvider
    }: {
      provider: JsedActionProvider;
      cut: boolean;
      oneputProvider: OneputActionProvider;
    }
  ) {
    return new PasteElementUI(ctl, editor, provider, cut, oneputProvider);
  }

  constructor(
    private ctl: Controller,
    private editor: Editor,
    private provider: JsedActionProvider,
    private cut: boolean,
    private oneputProvider: OneputActionProvider
  ) {}

  layout = {
    params: {
      menuTitle: this.title
    } satisfies JsedLayoutParams
  };

  get title() {
    if (this.cut) {
      return 'Cut Element';
    }
    return 'Copy Element';
  }

  get prompt() {
    return 'Navigate to a new element and paste';
  }

  onStart = () => {
    this.ctl.input.setPlaceholder(this.prompt);
  };

  onExit = () => {
    this.editor.focusOps.cancelPaste();
  };

  private cancel = () => {
    this.ctl.app.exit();
  };

  actions = () => ({
    ...this.oneputProvider.getActions(),
    ...this.provider.getActions(),
    // Escape cancels even with the menu open, thus no `when`.
    CANCEL_PASTE: {
      action: this.cancel,
      binding: { description: 'Cancel operation', bindings: ['Escape'] }
    }
  });

  menu = () => {
    return {
      id: 'PasteElementUI',
      focusBehaviour: 'first',
      items: [
        ...this.provider.getMenuItems([
          JsedAction.PASTE_BEFORE,
          JsedAction.PASTE_AFTER,
          JsedAction.PASTE_APPEND
        ]),
        stdMenuItem({
          id: 'EXIT',
          textContent: 'Cancel',
          left: (b) => [b.icon(icons.CircleX)],
          action: this.cancel
        })
      ]
    } satisfies Menu;
  };
}
