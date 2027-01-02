import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { Controller } from '@oneput/oneput';
import { byId, em, findTokenByText, makeRoot, p } from '../../../test/util.js';
import { Editor } from '../../Editor.js';
import { JSED_MARCHING_ANTS_CLASS, JSED_PASTE_READY_CLASS } from '../../../lib/core/taxonomy.js';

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

describe('getClipboardPreview', () => {
  test('empty', () => {
    // arrange
    const { editor } = setup(p({ id: 'p1' }, 'a b'));

    // act
    const preview = editor.cursorOps.getClipboardPreview();

    // assert
    expect(preview).toBeNull();
    editor.destroy();
  });

  test('element copy', () => {
    // arrange
    const { doc, editor } = setup(p({ id: 'p1' }, 'a b'));
    editor.state.clipboard.set({ kind: 'element', source: byId(doc, 'p1'), isCopy: true });

    // act
    const preview = editor.cursorOps.getClipboardPreview();

    // assert
    expect(preview).toBeNull();
    editor.destroy();
  });

  test.each(['copy', 'cut'] as const)('%s', (op) => {
    // arrange
    const { doc, editor } = setup(p({ id: 'p1' }, 'a b c'));
    editor.enterEditing(byId(doc, 'p1'));
    editor.extendNext();
    editor.cursorOps[op]();

    // act
    const preview = editor.cursorOps.getClipboardPreview();

    // assert
    expect(preview).toBe('a b');
    editor.destroy();
  });

  test.each([
    ['at the limit', 'abcde', 'abcde'],
    ['over the limit', 'abcdef', 'abcd…'],
    ['surrogate pairs', '😀😀😀😀😀😀', '😀😀😀😀…']
  ])('truncation: %s', (_, text, expected) => {
    // arrange
    const { editor } = setup(p({ id: 'p1' }, 'a'));
    const content = document.createElement('div');
    content.textContent = text;
    editor.state.clipboard.set({ kind: 'inline', content });

    // act
    const preview = editor.cursorOps.getClipboardPreview(5);

    // assert
    expect(preview).toBe(expected);
    editor.destroy();
  });

  test('<img> only', () => {
    // arrange
    const { doc, editor } = setup(
      '<p id="p1">a <span class="jsed-opaque" style="display:inline"><img></span></p>'
    );
    editor.enterEditing(byId(doc, 'p1'));
    editor.getCursor()!.place(doc.root.querySelector<HTMLElement>('.jsed-opaque')!);
    editor.cursorOps.copy();

    // act
    const preview = editor.cursorOps.getClipboardPreview();

    // assert
    expect(preview).toBe('image');
    editor.destroy();
  });

  test('element without text', () => {
    // arrange
    const { editor } = setup(p({ id: 'p1' }, 'a'));
    const content = document.createElement('div');
    content.append(document.createElement('br'));
    editor.state.clipboard.set({ kind: 'inline', content });

    // act
    const preview = editor.cursorOps.getClipboardPreview();

    // assert
    expect(preview).toBe('br');
    editor.destroy();
  });
});

describe('paste-ready cue', () => {
  test.each(['copy', 'cut'] as const)('%s, then the CURSOR moves', (op) => {
    // arrange
    const { doc, editor } = setup(p({ id: 'p1' }, 'a b c'));
    editor.enterEditing(byId(doc, 'p1'));

    // act
    editor.cursorOps[op]();
    editor.moveNext();

    // assert
    expect(doc.root.classList.contains(JSED_PASTE_READY_CLASS)).toBe(true);
    editor.destroy();
  });

  test.each(['cancelPaste', 'element copy', 'destroy'])('removed: %s', (by) => {
    // arrange
    const { doc, editor } = setup(p({ id: 'p1' }, 'a b'));
    editor.enterEditing(byId(doc, 'p1'));
    editor.cursorOps.copy();

    // act
    if (by === 'cancelPaste') editor.cursorOps.cancelPaste();
    if (by === 'element copy') {
      editor.state.clipboard.set({ kind: 'element', source: byId(doc, 'p1'), isCopy: true });
    }
    if (by === 'destroy') editor.destroy();

    // assert
    expect(doc.root.classList.contains(JSED_PASTE_READY_CLASS)).toBe(false);
    if (by !== 'destroy') editor.destroy();
  });

  test('not serialized', () => {
    // arrange
    const { doc, editor } = setup(p({ id: 'p1' }, 'a b'));
    editor.enterEditing(byId(doc, 'p1'));
    editor.cursorOps.copy();

    // act
    const html = editor.serialize();

    // assert
    expect(html).not.toContain(JSED_PASTE_READY_CLASS);
    editor.destroy();
  });
});

describe('cut inline (orchestration)', () => {
  let inlineStyle: HTMLStyleElement;
  beforeAll(() => {
    // See INLINE_COMPUTED_STYLE for happy-dom's missing inline defaults.
    inlineStyle = document.createElement('style');
    inlineStyle.textContent = 'em { display: inline; }';
    document.head.append(inlineStyle);
  });
  afterAll(() => inlineStyle.remove());

  test.each([
    ['TOKEN', 'c', 0, 'a <em>b</em> d', 'c', []],
    ['SELECTION leaving an element', 'b', 1, 'a  d', 'b c', ['b']]
  ] as const)('%s: one undo step, and the copy stays', (_, from, extend, expected, text, ems) => {
    // arrange
    const { doc, editor } = setup(p({ id: 'p1' }, 'a ', em('b'), ' c d'));
    editor.enterEditing(byId(doc, 'p1'));
    editor.getCursor()!.place(findTokenByText(doc.root, from));
    for (let i = 0; i < extend; i++) editor.extendNext();
    const html = () =>
      editor
        .serializeElement(byId(doc, 'p1'))
        ._unsafeUnwrap()
        .replace(/ class=""/g, '');
    const before = html();

    // act
    const cut = editor.cursorOps.cut();
    const after = html();
    editor.undo();

    // assert
    expect(cut).toBe(true);
    expect(after).toBe(expected);
    expect(html()).toBe(before);
    expect(editor.canUndo()).toBe(false);
    const entry = editor.state.clipboard.entry;
    const copy = entry?.kind === 'inline' ? entry.content : undefined;
    expect(copy?.textContent).toBe(text);
    expect(Array.from(copy!.querySelectorAll('em'), (el) => el.textContent)).toEqual(ems);
    editor.destroy();
  });

  test('cut then paste duplicates no ids or elements, through undo and redo', () => {
    // arrange
    const { doc, editor } = setup(p({ id: 'p1' }, 'a ', em({ id: 'e1' }, 'b c'), ' d'));
    editor.enterEditing(byId(doc, 'p1'));
    editor.getCursor()!.place(findTokenByText(doc.root, 'b'));
    editor.extendNext();
    const html = () =>
      editor
        .serializeElement(byId(doc, 'p1'))
        ._unsafeUnwrap()
        .replace(/ class=""/g, '');
    const before = html();

    // act
    const cut = editor.cursorOps.cut();
    const pasted = editor.cursorOps.paste();
    const after = html();
    const emCount = doc.root.querySelectorAll('em').length;
    editor.undo();
    editor.undo();
    const undone = html();
    editor.redo();
    editor.redo();

    // assert
    expect([cut, pasted]).toEqual([true, true]);
    expect(emCount).toBe(1);
    expect(doc.root.querySelectorAll('[id="e1"]')).toHaveLength(0);
    expect(undone).toBe(before);
    expect(html()).toBe(after);
    editor.destroy();
  });

  const img = '<img style="display:inline">';
  const br = '<br style="display:inline">';
  test.each([
    ['cut', 'trailing <img>', `a${img}`, 'a', 1],
    ['cut', 'trailing <br>', `a${br}`, 'a', 1],
    ['cut', '<br> between TOKENs', `a${br}b`, 'a', 2],
    ['cut', '<br> before the first selected TOKEN', `<em></em>${br}b`, '', 4],
    ['copy', 'trailing <img>', `a${img}`, 'a', 1],
    ['copy', 'trailing <br>', `a${br}`, 'a', 1],
    ['copy', '<br> between TOKENs', `a${br}b`, 'a', 2]
  ] as const)('%s then paste restores a %s', (op, _, inner, from, extend) => {
    // arrange
    const { doc, editor } = setup(`<p id="p1">${inner}</p>`);
    editor.enterEditing(byId(doc, 'p1'));
    if (from) editor.getCursor()!.place(findTokenByText(doc.root, from));
    for (let i = 0; i < extend; i++) editor.extendNext();
    const voids = () => doc.root.querySelectorAll('img, br').length;

    // act
    const taken = editor.cursorOps[op]();
    const left = voids();
    const pasted = editor.cursorOps.paste();

    // assert
    expect([taken, pasted]).toEqual([true, true]);
    expect(left).toBe(op === 'cut' ? 0 : 1);
    expect(voids()).toBe(1);
    const entry = editor.state.clipboard.entry;
    const copy = entry?.kind === 'inline' ? entry.content : undefined;
    expect(copy?.querySelectorAll('img, br')).toHaveLength(1);
    editor.destroy();
  });

  // 'next' and 'back' extend the SELECTION that many times from `from`.
  test.each([
    ['mid-sentence forward', 'The quick brown fox', 'quick', 'next', 1, 'fox'],
    ['mid-sentence backward', 'The quick brown fox', 'brown', 'back', 1, 'The'],
    ['end of the last LINE', 'The quick brown fox', 'brown', 'next', 1, 'quick'],
    ['start of the first LINE', 'The quick brown fox', 'quick', 'back', 1, 'brown'],
    ['a whole element', 'The <em>quick brown</em> fox', 'quick', 'next', 1, 'fox'],
    ['a whole element backward', 'The <em>quick brown</em> fox', 'brown', 'back', 1, 'The'],
    ['a <br>', `The quick<br style="display:inline">brown fox`, 'quick', 'next', 1, 'brown'],
    ['an <img>', `The quick <img style="display:inline"> brown fox`, 'quick', 'next', 1, 'fox']
  ] as const)('CURSOR seat after cut: %s', (_, inner, from, direction, extend, expected) => {
    // arrange
    const { doc, editor } = setup(`<p id="p1">${inner}</p>`);
    editor.enterEditing(byId(doc, 'p1'));
    editor.getCursor()!.place(findTokenByText(doc.root, from));
    for (let i = 0; i < extend; i++) {
      if (direction === 'next') editor.extendNext();
      else editor.extendPrevious();
    }
    const place = () => editor.getCursor()!.getPlace();

    // act
    editor.cursorOps.cut();
    const cut = place();
    editor.undo();
    editor.redo();

    // assert
    expect(cut.textContent).toBe(expected);
    expect(place()).toBe(cut);
    editor.destroy();
  });

  test.each([
    ['the end of a LINE', 'brown', 'next'],
    ['a whole LINE', 'The', 'next']
  ])('CURSOR goes on to the next LINE after cutting %s', (_, from, expected) => {
    // arrange
    const { doc, editor } = setup(p({ id: 'p1' }, 'The brown fox') + p({ id: 'p2' }, 'next line'));
    editor.enterEditing(byId(doc, 'p1'));
    editor.getCursor()!.place(findTokenByText(doc.root, from));
    editor.extendNext();
    if (from === 'The') editor.extendNext();

    // act
    editor.cursorOps.cut();

    // assert
    expect(editor.getCursor()!.getPlace().textContent).toBe(expected);
    editor.destroy();
  });

  test('readOnly refuses', () => {
    // arrange
    const { doc, editor } = setup(p({ id: 'p1' }, 'a b'));
    editor.enterEditing(byId(doc, 'p1'));
    editor.cursorOps.copy();
    editor.getCursor()!.place(findTokenByText(doc.root, 'b'));
    editor.setReadOnly(true);
    const entry = editor.state.clipboard.entry;
    const html = () =>
      editor
        .serializeElement(byId(doc, 'p1'))
        ._unsafeUnwrap()
        .replace(/ class=""/g, '');
    const before = html();

    // act
    const cut = editor.cursorOps.cut();

    // assert
    expect(editor.cursorOps.canCut()).toBe(false);
    expect(cut).toBe(false);
    expect(html()).toBe(before);
    expect(editor.state.clipboard.entry).toBe(entry);
    expect(editor.canUndo()).toBe(false);
    editor.destroy();
  });
});
