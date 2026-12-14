import { Controller } from '@oneput/oneput';
import { describe, expect, test } from 'vitest';
import { Editor } from '../../editor/Editor.js';
import { makeRoot } from '../../test/util.js';
import { isAnchorOnlyWrapper } from '../../lib/ops/selection.js';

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

describe('wrapping a selection spanning an ANCHOR-only wrapper', () => {
  test('<p></p><p>hello</p>: only hello is wrapped, undo/redo replay', () => {
    // arrange
    const { doc, editor } = start('<p></p><p>hello</p>');
    editor.handleEnter();
    editor.state.cursor?.extendNext();
    editor.state.cursor?.extendNext();

    // act
    editor.state.cursor?.wrap('em');

    // assert
    const [empty, full] = Array.from(doc.root.querySelectorAll('p'));
    expect(empty.querySelector('em')).toBeNull();
    expect(full.querySelector('em')?.textContent).toBe('hello');
    expect(doc.root.querySelectorAll('em')).toHaveLength(1);
    expectFocusAttached(doc, editor);
    editor.undo();
    expect(doc.root.querySelector('em')).toBeNull();
    expectFocusAttached(doc, editor);
    editor.redo();
    const [redoneEmpty, redoneFull] = Array.from(doc.root.querySelectorAll('p'));
    expect(redoneEmpty.querySelector('em')).toBeNull();
    expect(redoneFull.querySelector('em')?.textContent).toBe('hello');
    expectFocusAttached(doc, editor);
  });
});

describe('isAnchorOnlyWrapper', () => {
  function element(className: string, text = '') {
    const el = document.createElement('span');
    el.className = className;
    el.textContent = text;
    return el;
  }

  function wrapper(...children: HTMLElement[]) {
    const el = element('jsed-selection');
    el.append(...children);
    return el;
  }

  test('anchor plus deleted marker: anchor-only', () => {
    const el = wrapper(element('jsed-anchor-token'), element('jsed-deleted-space'));
    expect(isAnchorOnlyWrapper(el)).toBe(true);
  });

  test('anchor plus token: not anchor-only', () => {
    const el = wrapper(element('jsed-anchor-token'), element('jsed-token', 'hi'));
    expect(isAnchorOnlyWrapper(el)).toBe(false);
  });
});
