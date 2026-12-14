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

  test('readOnly exposes navigation only, toggling restores editing', () => {
    // arrange
    const document = makeRoot('<p id="p1">foo</p>');
    const ctl = Controller.createNull();
    const editor = Editor.createNull({ document, userInput: ctl.input, readOnly: true });
    editor.start();
    editor.nav.FOCUS(byId(document, 'p1'));
    const provider = JsedActionProvider.create(ctl, editor);
    const mutating = [
      JsedAction.ENTER,
      JsedAction.DELETE_FOCUSED_ELEMENT,
      JsedAction.COPY,
      JsedAction.CUT,
      JsedAction.PASTE_BEFORE,
      JsedAction.UNDO,
      JsedAction.REDO,
      JsedAction.WRAP_SELECTION
    ];

    // act
    const readOnlyActions = Object.keys(provider.getActions());
    const readOnlyBindings = Object.keys(provider.getBindings());
    const readOnlyItems = provider.getMenuItems(mutating);
    editor.setReadOnly(false);
    const editableActions = Object.keys(provider.getActions());
    const editableBindings = Object.keys(provider.getBindings());

    // assert
    expect(readOnlyActions).toContain(JsedAction.DOWN);
    expect(readOnlyBindings).toContain(JsedAction.DOWN);
    for (const id of mutating) {
      expect(readOnlyActions).not.toContain(id);
      expect(readOnlyBindings).not.toContain(id);
      expect(editableActions).toContain(id);
    }
    expect(readOnlyItems).toEqual(mutating.map(() => undefined));
    expect(editableBindings).toContain(JsedAction.ENTER);
    expect(editableBindings).toContain(JsedAction.UNDO);
  });
});
