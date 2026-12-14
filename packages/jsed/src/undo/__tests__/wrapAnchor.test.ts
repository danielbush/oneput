import { Controller } from '@oneput/oneput';
import { describe, expect, test } from 'vitest';
import { Editor } from '../../editor/Editor.js';
import { makeRoot } from '../../test/util.js';

function start(html: string) {
  const doc = makeRoot(html);
  const editor = Editor.createNull({ document: doc, userInput: Controller.createNull().input });
  editor.start();
  return { doc, editor };
}

function expectFocusAttached(doc: { root: HTMLElement }, editor: Editor) {
  const focus = editor.nav.getFocus();
  expect(focus && doc.root.contains(focus)).toBe(true);
}

describe('wrapping an empty ANCHOR', () => {
  test('<p></p>: wrap is refused, undo/redo keep focus attached', () => {
    // arrange
    const { doc, editor } = start('<p></p>');
    editor.handleEnter();
    const before = doc.root.innerHTML;

    // act
    editor.state.cursor?.wrap('strong');
    editor.exitEditing();

    // assert
    expect(doc.root.querySelector('strong')).toBeNull();
    expect(doc.root.innerHTML).not.toBe('');
    expectFocusAttached(doc, editor);
    for (const action of ['undo', 'redo', 'undo'] as const) {
      editor[action]();
      expect(doc.root.querySelector('strong')).toBeNull();
      expectFocusAttached(doc, editor);
    }
    expect(before).toContain('jsed-anchor-token');
  });

  test('empty li then p: wrap then exitEditing keeps focus attached', () => {
    // arrange
    const { doc, editor } = start('<ul><li>one</li><li></li></ul><p></p>');
    editor.moveDown();
    editor.handleEnter();

    // act
    editor.state.cursor?.wrap('strong');
    editor.exitEditing();

    // assert
    expect(doc.root.querySelector('strong')).toBeNull();
    expectFocusAttached(doc, editor);
  });

  test('double wrap, moveUp, insertBefore keeps focus attached', () => {
    // arrange
    const { doc, editor } = start('<p></p>');
    editor.handleEnter();

    // act
    editor.state.cursor?.wrap('strong');
    editor.state.cursor?.wrap('em');
    editor.moveUp();
    editor.focusOps.insertNewBefore({ tagName: 'p' });

    // assert
    expect(doc.root.querySelector('strong, em')).toBeNull();
    expectFocusAttached(doc, editor);
    editor.undo();
    expectFocusAttached(doc, editor);
    editor.redo();
    expectFocusAttached(doc, editor);
    editor.undo();
    expectFocusAttached(doc, editor);
  });
});
