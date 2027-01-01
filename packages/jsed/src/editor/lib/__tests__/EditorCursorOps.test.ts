import { describe, expect, test } from 'vitest';
import { Controller } from '@oneput/oneput';
import { byId, findTokenByText, makeRoot, p } from '../../../test/util.js';
import { Editor } from '../../Editor.js';
import { JSED_MARCHING_ANTS_CLASS } from '../../../lib/core/taxonomy.js';

function setup(html: string) {
  const doc = makeRoot(html);
  const editor = Editor.createNull({ document: doc, userInput: Controller.createNull().input });
  editor.start();
  return { doc, editor };
}

describe('copy and paste inline (orchestration)', () => {
  test('a SELECTION pastes repeatedly, and the copy stays pending', () => {
    // arrange
    const { doc, editor } = setup(p({ id: 'p1' }, 'a b c'));
    editor.enterEditing(byId(doc, 'p1'));
    editor.extendNext();
    editor.cursorOps.copy();

    // act
    const first = editor.cursorOps.pasteAfter();
    const second = editor.cursorOps.pasteAfter();

    // assert
    expect([first, second]).toEqual([true, true]);
    expect(editor.serializeElement(byId(doc, 'p1'))._unsafeUnwrap()).toBe('a b a b a b c');
    expect(editor.cursorOps.canPaste()).toBe(true);
    editor.destroy();
  });

  test('the copy survives edits and undo, without marching ants', () => {
    // arrange
    const { doc, editor } = setup(p({ id: 'p1' }, 'a b'));
    editor.enterEditing(byId(doc, 'p1'));
    editor.cursorOps.copy();

    // act
    editor.getCursor()!.replaceWithText('z');
    editor.undo();

    // assert
    expect(editor.cursorOps.canPaste()).toBe(true);
    expect(doc.root.querySelector(`.${JSED_MARCHING_ANTS_CLASS}`)).toBeNull();
    editor.destroy();
  });

  test.each([
    ['SELECTION', 'a a'],
    ['CURSOR_PREPEND', 'a a b c'],
    ['CURSOR_INSERT_BEFORE', 'a a b c'],
    ['resting TOKEN', 'a b a c']
  ] as const)('paste routing: %s', (routing, expected) => {
    // arrange
    const { doc, editor } = setup(p({ id: 'p1' }, 'a b c'));
    editor.enterEditing(byId(doc, 'p1'));
    editor.cursorOps.copy();
    editor.getCursor()!.place(findTokenByText(doc.root, 'b'));
    if (routing === 'SELECTION') editor.extendNext();
    else if (routing !== 'resting TOKEN') editor.getCursor()!.setInsertState(routing);

    // act
    const pasted = editor.cursorOps.paste();

    // assert
    expect(pasted).toBe(true);
    expect(editor.serializeElement(byId(doc, 'p1'))._unsafeUnwrap()).toBe(expected);
    editor.destroy();
  });

  test.each(['readOnly', 'not editing', 'no inline copy'])('pasteOver refused: %s', (reason) => {
    // arrange
    const { doc, editor } = setup(p({ id: 'p1' }, 'a b'));
    editor.enterEditing(byId(doc, 'p1'));
    editor.cursorOps.copy();
    editor.extendNext();
    if (reason === 'readOnly') editor.setReadOnly(true);
    if (reason === 'not editing') editor.exitEditing();
    if (reason === 'no inline copy') editor.cursorOps.cancelPaste();
    const selection = editor.getCursor()?.getSelection();
    const before = byId(doc, 'p1').innerHTML;

    // act
    const pasted = editor.cursorOps.pasteOver();

    // assert
    expect(pasted).toBe(false);
    expect(editor.getCursor()?.getSelection()).toBe(selection);
    expect(byId(doc, 'p1').innerHTML).toBe(before);
    editor.destroy();
  });

  test('cancelPaste', () => {
    // arrange
    const { doc, editor } = setup(p({ id: 'p1' }, 'a b'));
    editor.enterEditing(byId(doc, 'p1'));
    editor.cursorOps.copy();

    // act
    const cancelled = editor.cursorOps.cancelPaste();

    // assert
    expect(cancelled).toBe(true);
    expect(editor.cursorOps.canPaste()).toBe(false);
    editor.destroy();
  });

  test('FOCUS cancelPaste clears an inline copy', () => {
    // arrange
    const { doc, editor } = setup(p({ id: 'p1' }, 'a b'));
    editor.enterEditing(byId(doc, 'p1'));
    editor.cursorOps.copy();
    editor.exitEditing();

    // act
    const cancelled = editor.focusOps.cancelPaste();

    // assert
    expect(cancelled).toBe(true);
    expect(editor.state.clipboard.entry).toBeNull();
    editor.destroy();
  });

  test('nothing to copy on an ANCHOR', () => {
    // arrange
    const { doc, editor } = setup(p({ id: 'p1' }));
    editor.enterEditing(byId(doc, 'p1'));

    // act
    const copied = editor.cursorOps.copy();

    // assert
    expect(editor.cursorOps.canCopy()).toBe(false);
    expect(copied).toBe(false);
    editor.destroy();
  });

  test('a refused paste keeps the SELECTION', () => {
    // arrange
    const { doc, editor } = setup('<p id="p1"><a href="#y">a b</a></p>');
    editor.enterEditing(byId(doc, 'p1'));
    editor.extendNext();
    const content = document.createElement('div');
    const opaque = document.createElement('span');
    opaque.className = 'jsed-opaque';
    const link = document.createElement('a');
    link.textContent = 'X';
    opaque.append(link);
    content.append(opaque);
    editor.state.clipboard.set({ kind: 'inline', content });
    const selection = editor.getCursor()!.getSelection();
    const before = byId(doc, 'p1').innerHTML;

    // act
    const pasted = editor.cursorOps.pasteAfter();

    // assert
    expect(pasted).toBe(false);
    expect(selection).toBeDefined();
    expect(editor.getCursor()!.getSelection()).toBe(selection);
    expect(byId(doc, 'p1').innerHTML).toBe(before);
    editor.destroy();
  });

  test('readOnly refuses', () => {
    // arrange
    const { doc, editor } = setup(p({ id: 'p1' }, 'a b'));
    editor.enterEditing(byId(doc, 'p1'));
    editor.getCursor()!.place(findTokenByText(doc.root, 'b'));
    editor.cursorOps.copy();
    editor.setReadOnly(true);

    // act
    const pasted = editor.cursorOps.pasteAfter();

    // assert
    expect(editor.cursorOps.canPaste()).toBe(false);
    expect(pasted).toBe(false);
    expect(editor.canUndo()).toBe(false);
    editor.destroy();
  });
});
