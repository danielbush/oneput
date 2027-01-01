import type { Controller, AppObject } from '@oneput/oneput';
import { stdMenuItem } from '@oneput/oneput/shared/ui/menuItems/stdMenuItem.js';
import { JsedDocument } from '@oneput/jsed';
import { Layout } from '../../layout.js';
import { EditorUI } from '../editor/EditorUI.js';
import { icons } from '../../shared/icons.js';

export class Root implements AppObject {
  static create(ctl: Controller) {
    return new Root(ctl, {
      JsedDocument: (root) => JsedDocument.create(root),
      EditorUI: ({ document }) => EditorUI.create(ctl, { document })
    });
  }

  constructor(
    private ctl: Controller,
    private create: {
      JsedDocument: (root: HTMLElement) => JsedDocument;
      EditorUI: (params: { document: JsedDocument }) => EditorUI;
    }
  ) {}

  layout = {
    layout: Layout.create,
    params: { menuTitle: 'Root' }
  };

  onStart = () => {
    // Edit straight away...
    this.actions.EDIT.action();
  };

  actions = {
    EDIT: {
      action: () => {
        const docRoot = document.querySelector('#test-doc') as HTMLElement;
        this.ctl.app.run(
          this.create.EditorUI({
            document: this.create.JsedDocument(docRoot)
          })
        );
        this.ctl.menu.closeMenu();
      }
    }
  };

  menu = () => ({
    id: 'root',
    items: [
      stdMenuItem({
        id: 'load-doc',
        textContent: 'Start editing...',
        action: this.actions.EDIT.action,
        left: (b) => [b.icon(icons.File)]
      })
    ]
  });
}
