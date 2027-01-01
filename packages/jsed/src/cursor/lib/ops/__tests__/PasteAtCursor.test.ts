import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { Controller } from '@oneput/oneput';
import { Editor } from '../../../../editor/Editor.js';
import type { JsedDocument } from '../../../../JsedDocument.js';
import { byId, findTokenByText, identifyChildren, makeRoot } from '../../../../test/util.js';

let inlineStyle: HTMLStyleElement;
beforeAll(() => {
  inlineStyle = document.createElement('style');
  inlineStyle.textContent = 'a, em, strong { display: inline; }';
  document.head.append(inlineStyle);
});
afterAll(() => inlineStyle.remove());

/** An editor with `copy` on the inline clipboard and the CURSOR on `seat`. */
function setup(html: string, copy: string, seat: string) {
  const doc = makeRoot(html);
  const editor = Editor.createNull({ document: doc, userInput: Controller.createNull().input });
  editor.start();
  editor.enterEditing(byId(doc, 'from'));
  editor.getCursor()!.place(findTokenByText(byId(doc, 'from'), copy));
  editor.cursorOps.copy();
  editor.exitEditing();
  editor.enterEditing(byId(doc, 'to'));
  if (seat) editor.getCursor()!.place(findTokenByText(byId(doc, 'to'), seat));
  return { doc, editor };
}

/** The authored HTML of `#to`. */
function html(editor: Editor, doc: JsedDocument): string {
  return editor.serializeElement(byId(doc, 'to'))._unsafeUnwrap();
}

function cleanup(editor: Editor): void {
  const { tokenizer } = editor.state;
  while (tokenizer.getDetokenizer().cleanupOne((line) => tokenizer.lineContainsCursor(line)));
}

describe('PasteAtCursor', () => {
  test.each([
    ['after', 'a', 'a X b'],
    ['after', 'b', 'a b X'],
    ['before', 'a', 'X a b'],
    ['before', 'b', 'a X b']
  ] as const)('%s "%s"', (position, seat, expected) => {
    // arrange
    const { doc, editor } = setup('<p id="from">X</p><p id="to">a b</p>', 'X', seat);
    const original = findTokenByText(byId(doc, 'to'), seat);

    // act
    editor.cursorOps[position === 'before' ? 'pasteBefore' : 'pasteAfter']();
    const pasted = editor.getCursor()!.getPlace();

    // assert
    expect(html(editor, doc)).toBe(expected);
    expect(pasted.textContent).toBe('X');

    // act
    editor.undo();

    // assert
    expect(html(editor, doc)).toBe('a b');
    expect(editor.getCursor()!.getPlace()).toBe(original);

    // act
    editor.redo();

    // assert
    expect(html(editor, doc)).toBe(expected);
    expect(editor.getCursor()!.getPlace()).toBe(pasted);
    editor.destroy();
  });

  test('formatting kept', () => {
    // arrange
    const { doc, editor } = setup('<p id="from"><em>X</em></p><p id="to">a b</p>', 'X', 'a');

    // act
    editor.cursorOps.pasteAfter();

    // assert
    expect(html(editor, doc)).toBe('a <em>X</em> b');
    editor.destroy();
  });

  test('ANCHOR seat', () => {
    // arrange
    const { doc, editor } = setup('<p id="from">X</p><p id="to"></p>', 'X', '');
    const before = identifyChildren(byId(doc, 'to'));

    // act
    editor.cursorOps.pasteAfter();

    // assert
    expect(before).toEqual(['[anchor]']);
    expect(identifyChildren(byId(doc, 'to'))).toEqual(['[deleted-element]', 'X']);

    // act
    editor.undo();

    // assert
    expect(identifyChildren(byId(doc, 'to'))).toEqual(['[anchor]', '[deleted-element]']);

    // act
    editor.redo();

    // assert
    expect(html(editor, doc)).toBe('X');
    editor.destroy();
  });

  test('link into link', () => {
    // arrange
    const { doc, editor } = setup(
      '<p id="from"><a href="#x">X</a></p><p id="to"><a href="#y">a b</a></p>',
      'X',
      'a'
    );

    // act
    editor.cursorOps.pasteAfter();

    // assert
    expect(html(editor, doc)).toBe('<a href="#y">a X b</a>');
    editor.destroy();
  });

  test('link inside an INLINE_OPAQUE into link', () => {
    // arrange
    const { doc, editor } = setup(
      '<p id="from">X</p><p id="to"><a href="#y">a b</a></p>',
      'X',
      'a'
    );
    const content = document.createElement('div');
    const opaque = document.createElement('span');
    opaque.className = 'jsed-opaque';
    const link = document.createElement('a');
    link.textContent = 'X';
    opaque.append(link);
    content.append(opaque);

    // act
    const record = editor.getCursor()!.pasteInline(content, 'after');

    // assert
    expect(record).toBeUndefined();
    expect(html(editor, doc)).toBe('<a href="#y">a b</a>');
    expect(editor.canUndo()).toBe(false);
    editor.destroy();
  });

  test('OPAQUE not inline at the destination', () => {
    // arrange: the block OPAQUE makes normalization wrap the TOKENs in IMPLICIT_LINEs
    const style = document.createElement('style');
    style.textContent = '.jsed-opaque { display: block; }';
    document.head.append(style);
    const { doc, editor } = setup('<p id="from">X</p><p id="to">a b</p>', 'X', 'a');
    const content = document.createElement('div');
    const opaque = document.createElement('span');
    opaque.className = 'jsed-opaque';
    content.append(opaque);
    const before = byId(doc, 'to').innerHTML;
    const seat = editor.getCursor()!.getPlace();

    // act
    const record = editor.getCursor()!.pasteInline(content, 'after');

    // assert
    expect(record).toBeUndefined();
    expect(byId(doc, 'to').innerHTML).toBe(before);
    expect(editor.getCursor()!.getPlace()).toBe(seat);
    expect(editor.canUndo()).toBe(false);
    style.remove();
    editor.destroy();
  });

  test('em into em', () => {
    // arrange
    const { doc, editor } = setup(
      '<p id="from"><em>X</em></p><p id="to"><em>a b</em></p>',
      'X',
      'a'
    );

    // act
    editor.cursorOps.pasteAfter();

    // assert
    expect(html(editor, doc)).toBe('<em>a X b</em>');
    editor.destroy();
  });

  test('cleanup between paste, undo and redo', () => {
    // arrange: a SYNTACTIC_SPLIT boundary after `a`, so a SEPARATOR is added on both sides
    const { doc, editor } = setup('<p id="from"><em>X Y</em></p><p id="to">a.b</p>', 'X', 'a');
    editor.cursorOps.pasteAfter();
    const pasted = editor.getCursor()!.getPlace();
    const after = html(editor, doc);
    editor.exitEditing();
    editor.enterEditing(byId(doc, 'from'));

    // act
    cleanup(editor);
    editor.undo();
    const undone = html(editor, doc);
    editor.getCursor()?.place(findTokenByText(byId(doc, 'to'), 'b'));
    editor.exitEditing();
    editor.enterEditing(byId(doc, 'from'));
    cleanup(editor);
    editor.redo();

    // assert
    expect(after).toBe('a <em>X</em> .b');
    expect(undone).toBe('a.b');
    expect(html(editor, doc)).toBe(after);
    expect(pasted.isConnected).toBe(true);
    editor.destroy();
  });
});
