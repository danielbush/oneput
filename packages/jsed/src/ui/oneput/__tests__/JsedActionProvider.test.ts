import { Controller } from '@oneput/oneput';
import { describe, expect, test } from 'vitest';
import { Editor } from '../../../editor/Editor.js';
import { byId, makeRoot } from '../../../test/util.js';
import { JsedActionProvider } from '../JsedActionProvider.js';
import { JsedAction } from '../JsedAction.js';

describe('JsedActionProvider', () => {
  test('filtered menu items', () => {
    // arrange
    const document = makeRoot('<p id="p1">foo</p>');
    const ctl = Controller.createNull();
    const editor = Editor.createNull({ document, userInput: ctl.input });
    const provider = JsedActionProvider.create(ctl, editor).filter([JsedAction.PASTE_BEFORE]);

    // act
    const items = provider.getMenuItems([JsedAction.PASTE_BEFORE, JsedAction.PASTE_AFTER]);

    // assert
    expect(items.map((item) => item && item.id)).toEqual(['PASTE_BEFORE', undefined]);
  });

  test('filtered actions', () => {
    // arrange
    const document = makeRoot('<p id="p1">foo</p>');
    const ctl = Controller.createNull();
    const editor = Editor.createNull({ document, userInput: ctl.input });
    const provider = JsedActionProvider.create(ctl, editor).filter([JsedAction.PASTE_BEFORE]);

    // act
    const actions = provider.getActions();

    // assert
    expect(Object.keys(actions)).toEqual([JsedAction.PASTE_BEFORE]);
  });

  test('menu item predicates', () => {
    // arrange
    const document = makeRoot('<p id="p1">foo</p>');
    const ctl = Controller.createNull();
    const editor = Editor.createNull({ document, userInput: ctl.input });
    const provider = JsedActionProvider.create(ctl, editor).filter([JsedAction.UNDO]);

    // act
    const actions = provider.getActions();
    const items = provider.getMenuItems([JsedAction.UNDO]);

    // assert
    expect(actions[JsedAction.UNDO]).toBeDefined();
    expect(items).toEqual([undefined]);
  });

  test('readOnly hides mutating menu items and paste does not exit or mutate', () => {
    // arrange
    const document = makeRoot('<p id="p1">foo</p>');
    const ctl = Controller.createNull();
    const editor = Editor.createNull({ document, userInput: ctl.input, readOnly: true });
    editor.start();
    editor.nav.FOCUS(byId(document, 'p1'));
    const before = document.root.innerHTML;
    const provider = JsedActionProvider.create(ctl, editor);
    const hidden = [
      JsedAction.ENTER,
      JsedAction.DELETE_FOCUSED_ELEMENT,
      JsedAction.COPY,
      JsedAction.PASTE_BEFORE,
      JsedAction.UNDO,
      JsedAction.REDO
    ];

    // act
    const items = provider.getMenuItems(hidden);
    const app = {};
    ctl.app.run(app);
    provider.getActions()[JsedAction.PASTE_BEFORE]!.action(ctl, undefined as never);

    // assert
    expect(items).toEqual(hidden.map(() => undefined));
    expect(ctl.app.isCurrent(app)).toBe(true);
    expect(document.root.innerHTML).toBe(before);
  });
});
