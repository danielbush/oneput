import { Controller } from '@oneput/oneput';
import { describe, expect, test } from 'vitest';
import { byId, makeRoot } from '../../../../test/util.js';
import { JsedUI } from '../../JsedUI.js';

describe('PasteElementUI', () => {
  test.each([{ menuOpen: true }, { menuOpen: false }])(
    'Escape cancels, menuOpen: $menuOpen',
    async ({ menuOpen }) => {
      // arrange
      const document = makeRoot('<p id="p1">foo</p><p id="p2">bar</p>');
      const ctl = Controller.createNull();
      ctl.ui.setLayout({ configure: () => {} });
      const editorUI = JsedUI.createNull(ctl, { document });
      ctl.simulateStart(() => editorUI);
      editorUI.editor.nav.REQUEST_FOCUS(byId(document, 'p1'));
      await ctl.simulateOpenMenu();
      ctl.simulateMenuItemClick('COPY_ELEMENT');
      if (menuOpen) await ctl.simulateOpenMenu();
      else ctl.menu.closeMenu();
      expect(ctl.app.isCurrent(editorUI)).toBe(false);

      // act
      await ctl.simulateKey('Escape');

      // assert
      expect(ctl.app.isCurrent(editorUI)).toBe(true);
    }
  );

  test('Cancel menu item', async () => {
    // arrange
    const document = makeRoot('<p id="p1">foo</p><p id="p2">bar</p>');
    const ctl = Controller.createNull();
    ctl.ui.setLayout({ configure: () => {} });
    const editorUI = JsedUI.createNull(ctl, { document });
    ctl.simulateStart(() => editorUI);
    editorUI.editor.nav.REQUEST_FOCUS(byId(document, 'p1'));
    await ctl.simulateOpenMenu();
    ctl.simulateMenuItemClick('COPY_ELEMENT');
    await ctl.simulateOpenMenu();
    expect(ctl.app.isCurrent(editorUI)).toBe(false);

    // act
    ctl.simulateMenuItemClick('EXIT');

    // assert
    expect(ctl.app.isCurrent(editorUI)).toBe(true);
  });
});
