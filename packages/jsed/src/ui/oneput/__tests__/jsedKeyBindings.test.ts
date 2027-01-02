import { Controller } from '@oneput/oneput';
import { afterEach, describe, expect, test } from 'vitest';
import { Editor } from '../../../editor/Editor.js';
import { makeRoot } from '../../../test/util.js';
import { JsedAction } from '../JsedAction.js';
import { jsedKeyBindings } from '../jsedKeyBindings.js';

const cleanups: Array<() => void> = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

function start(html: string, readOnly = false) {
  const ctl = Controller.createNull({ menuOpen: false });
  cleanups.push(() => ctl._destroy());
  const doc = makeRoot(html);
  const editor = Editor.createNull({ document: doc, userInput: ctl.input, readOnly });
  editor.start();
  cleanups.push(() => editor.destroy());
  const actions = jsedKeyBindings(ctl, editor);
  ctl.app.run({ actions: () => actions });
  return { ctl, editor, actions };
}

describe('jsedKeyBindings', () => {
  test('editable: exposes the 18 pure editor shortcuts and no app-stack keys', () => {
    // arrange & act
    const { actions } = start('<p>one</p><p>two</p>');

    // assert
    expect(Object.keys(actions)).toHaveLength(18);
    expect(actions[JsedAction.SOFT_EXIT]).toBeUndefined();
    expect(actions[JsedAction.CUT]).toBeUndefined();
    expect(actions[JsedAction.COPY]).toBeUndefined();
    expect(actions[JsedAction.PASTE_AFTER]).toBeUndefined();
  });

  test('read-only: exposes navigation shortcuts only', () => {
    // arrange & act
    const { actions } = start('<p>one</p><p>two</p>', true);

    // assert
    expect(Object.keys(actions)).toEqual([
      JsedAction.DOWN,
      JsedAction.UP,
      JsedAction.NEXT,
      JsedAction.PREVIOUS,
      JsedAction.RIGHT_ARROW,
      JsedAction.LEFT_ARROW,
      JsedAction.REVEAL
    ]);
  });

  test('navigation: ArrowDown moves FOCUS to next sibling', async () => {
    // arrange
    const { ctl, editor } = start('<p id="a">one</p><p id="b">two</p>');
    expect(editor.nav.getFocus()?.id).toBe('a');

    // act
    await ctl.simulateKey('ArrowDown');

    // assert
    expect(editor.nav.getFocus()?.id).toBe('b');
  });

  test('editing: Enter starts CURSOR mode when editable', async () => {
    // arrange
    const { ctl, editor } = start('<p>one two</p>');
    expect(editor.isEditing()).toBe(false);

    // act
    await ctl.simulateKey('Enter');

    // assert
    expect(editor.isEditing()).toBe(true);
  });

  test('editing: no Control+c prefix shortcuts', () => {
    // arrange
    const { ctl, editor } = start('<p>one two</p>');
    editor.enterEditing();

    // act
    const actions = jsedKeyBindings(ctl, editor);

    // assert
    expect(actions[JsedAction.COPY_EMPTY_PREVIOUS]).toBeUndefined();
    expect(actions[JsedAction.COPY_EMPTY_NEXT]).toBeUndefined();
  });

  test('read-only: Enter does not start CURSOR mode', async () => {
    // arrange
    const { ctl, editor } = start('<p>one two</p>', true);

    // act
    await ctl.simulateKey('Enter');

    // assert
    expect(editor.isEditing()).toBe(false);
  });
});
