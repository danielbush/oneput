import { describe, expect, test } from 'vitest';
import { Controller } from '@oneput/oneput';
import { Editor } from '../../Editor.js';
import { em, frag, inlineStyleHack, li, makeRoot, p, ul } from '../../../test/util.js';
import type { JsedDocument } from '../../../JsedDocument.js';

function createNullEditor(doc: JsedDocument): Editor {
  return Editor.createNull({ document: doc, userInput: Controller.createNull().input });
}

const selectionWrappers = (doc: JsedDocument) =>
  doc.root.querySelectorAll('.jsed-selection').length;

/** The editor's FOCUS and CURSOR seat must be live and never a selection wrapper. */
function expectLiveFocusAndCursor(editor: Editor, doc: JsedDocument) {
  const focus = editor.state.nav.getFocus();
  expect(focus && doc.root.contains(focus)).toBe(true);
  expect(focus?.classList.contains('jsed-selection')).toBe(false);
  const seat = editor.state.cursor?.getPlace();
  if (seat) {
    expect(doc.root.contains(seat)).toBe(true);
    expect(seat.closest('.jsed-selection')).toBeNull();
  }
}

describe('active CursorSelection is cancelled before non-consuming ops', () => {
  test('empty li: handleEnter + insertBefore + undo/redo/undo', () => {
    // arrange
    const doc = makeRoot(ul(li()));
    const editor = createNullEditor(doc);
    editor.start();
    editor.enterEditing();
    editor.extendNext();
    expect(selectionWrappers(doc)).toBeGreaterThan(0);

    // act & assert
    editor.handleEnter();
    expect(selectionWrappers(doc)).toBe(0);
    expectLiveFocusAndCursor(editor, doc);

    editor.exitEditing();
    editor.focusOps.insertNewBefore({ tagName: 'li' });
    expect(selectionWrappers(doc)).toBe(0);

    for (const step of ['undo', 'undo', 'redo', 'redo', 'undo'] as const) {
      editor[step]();
      expect(selectionWrappers(doc)).toBe(0);
      expectLiveFocusAndCursor(editor, doc);
    }
  });

  test('insertBefore while selection active', () => {
    // arrange
    const doc = makeRoot(ul(li()));
    const editor = createNullEditor(doc);
    editor.start();
    editor.enterEditing();
    editor.extendNext();

    // act
    editor.focusOps.insertNewBefore({ tagName: 'li' });

    // assert
    expect(selectionWrappers(doc)).toBe(0);
    expectLiveFocusAndCursor(editor, doc);
  });

  test('p one two: handleEnter splits + undo/redo/undo', () => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1' }, 'one two')));
    const editor = createNullEditor(doc);
    editor.start();
    editor.enterEditing();
    editor.extendNext();
    expect(selectionWrappers(doc)).toBeGreaterThan(0);

    // act & assert
    editor.handleEnter();
    expect(selectionWrappers(doc)).toBe(0);
    expect(doc.root.querySelectorAll('p').length).toBe(2);

    for (const step of ['undo', 'redo', 'undo'] as const) {
      editor[step]();
      expect(selectionWrappers(doc)).toBe(0);
      expectLiveFocusAndCursor(editor, doc);
    }
  });

  test('edit then extendNext then undo/redo', () => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1' }, 'one two three')));
    const editor = createNullEditor(doc);
    editor.start();
    editor.enterEditing();
    editor.handleEnter();
    editor.extendNext();
    expect(selectionWrappers(doc)).toBeGreaterThan(0);

    // act & assert
    editor.undo();
    expect(selectionWrappers(doc)).toBe(0);
    expectLiveFocusAndCursor(editor, doc);

    editor.extendNext();
    editor.redo();
    expect(selectionWrappers(doc)).toBe(0);
    expectLiveFocusAndCursor(editor, doc);
  });
});

describe('FOCUS and input after cancel', () => {
  test('extend twice, shrink once, split: FOCUS live, input on cursor token', () => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1' }, 'one two three four')));
    const ctl = Controller.createNull();
    const editor = Editor.createNull({ document: doc, userInput: ctl.input });
    editor.start();
    editor.enterEditing();
    editor.extendNext();
    editor.extendNext();
    editor.extendPrevious();
    expect(selectionWrappers(doc)).toBeGreaterThan(0);

    // act
    editor.handleEnter();

    // assert
    expect(selectionWrappers(doc)).toBe(0);
    expectLiveFocusAndCursor(editor, doc);
    const seat = editor.state.cursor?.getPlace();
    expect(seat).toBeTruthy();
    expect(ctl.input.getInputValue()).toBe(seat?.textContent);
    expect(doc.root.querySelectorAll('p').length).toBe(2);
  });

  test('extend twice, shrink once, undo: FOCUS live', () => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1' }, 'one two three four')));
    const ctl = Controller.createNull();
    const editor = Editor.createNull({ document: doc, userInput: ctl.input });
    editor.start();
    editor.enterEditing();
    editor.handleEnter();
    editor.extendNext();
    editor.extendNext();
    editor.extendPrevious();

    // act
    editor.undo();

    // assert
    expect(selectionWrappers(doc)).toBe(0);
    expectLiveFocusAndCursor(editor, doc);
    expect(ctl.input.getInputValue()).toBe(editor.state.cursor?.getPlace().textContent);
  });
});

describe('history with a selection', () => {
  test('undo with empty history keeps selection', () => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1' }, 'one two')));
    const editor = createNullEditor(doc);
    editor.start();
    editor.enterEditing();
    editor.extendNext();

    // act
    editor.undo();

    // assert
    expect(selectionWrappers(doc)).toBeGreaterThan(0);
  });

  test('split, undo, redo: content and cursor', () => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1' }, 'one two')));
    const editor = createNullEditor(doc);
    editor.start();
    editor.enterEditing();
    editor.extendNext();
    editor.handleEnter();
    const split = doc.root.querySelectorAll('p').length;

    // act & assert
    editor.undo();
    expect(doc.root.querySelectorAll('p').length).toBe(1);
    expect(doc.root.textContent?.replace(/\s+/g, ' ').trim()).toBe('one two');
    expectLiveFocusAndCursor(editor, doc);
    expect(editor.state.cursor?.getPlace().closest('p')).toBe(doc.root.querySelector('p'));

    editor.redo();
    expect(doc.root.querySelectorAll('p').length).toBe(split);
    expect(doc.root.textContent?.replace(/\s+/g, ' ').trim()).toBe('one two');
    expectLiveFocusAndCursor(editor, doc);
    const paras = doc.root.querySelectorAll('p');
    expect(editor.state.cursor?.getPlace().closest('p')).toBe(paras[paras.length - 1]);
  });
});

describe('view-level movement with a selection', () => {
  const ops = ['moveUp', 'moveDown', 'moveNext', 'movePrevious'] as const;

  test('em one: handleEnter, extendNext, moveUp, insertBefore + undo/redo', () => {
    // arrange
    const doc = makeRoot(frag(p(em('one'))));
    const editor = createNullEditor(doc);
    editor.start();
    editor.handleEnter();
    editor.extendNext();

    // act
    editor.moveUp();
    editor.focusOps.insertNewBefore({ tagName: 'p' });

    // assert
    expect(selectionWrappers(doc)).toBe(0);
    expectLiveFocusAndCursor(editor, doc);
    for (const step of ['undo', 'redo', 'undo'] as const) {
      editor[step]();
      expect(selectionWrappers(doc)).toBe(0);
      expectLiveFocusAndCursor(editor, doc);
    }
  });

  test.each(ops)('%s with active selection leaves live FOCUS', (op) => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1' }, 'one two three')));
    const editor = createNullEditor(doc);
    editor.start();
    editor.enterEditing();
    editor.extendNext();
    expect(selectionWrappers(doc)).toBeGreaterThan(0);

    // act
    editor[op]();

    // assert
    expect(selectionWrappers(doc)).toBe(0);
    expectLiveFocusAndCursor(editor, doc);
  });

  test('p em one: selection back to the leading ANCHOR + handleDelete', () => {
    // arrange
    const doc = makeRoot(p(em(inlineStyleHack, 'one')));
    const editor = createNullEditor(doc);
    editor.start();
    editor.handleEnter();
    editor.extendNext();
    editor.extendPrevious();
    expect(editor.nav.getFocus()).toBe(doc.root.querySelector('p'));

    // act
    editor.handleDelete();

    // assert
    expect(editor.canUndo()).toBe(false);
    expect(selectionWrappers(doc)).toBe(0);
    expect(editor.nav.getFocus()).toBe(doc.root.querySelector('p'));
    expectLiveFocusAndCursor(editor, doc);
  });
});
