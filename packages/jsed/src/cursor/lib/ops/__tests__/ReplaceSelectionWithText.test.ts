import { Controller } from '@oneput/oneput';
import { describe, expect, test } from 'vitest';
import { Editor } from '../../../../editor/Editor.js';
import { EditorState } from '../../../../editor/lib/EditorState.js';
import { removeArtifacts } from '../../../../lib/ops/document.js';
import { getValue } from '../../../../lib/ops/token.js';
import { inlineStyleHackVal, makeRoot } from '../../../../test/util.js';

/** An editor in edit mode on the first seat of the focused FOCUSABLE. */
function startEditing(html: string) {
  const doc = makeRoot(html);
  const editor = new Editor(
    EditorState.createNull({ document: doc, userInput: Controller.createNull().input })
  );
  editor.start();
  editor.handleEnter();
  const content = () => {
    const clone = doc.root.cloneNode(true) as HTMLElement;
    removeArtifacts(clone);
    return clone.innerHTML.replace(/ class=""/g, '');
  };
  const seatText = () => getValue(editor.getCursor()!.getPlace());
  return { doc, editor, content, seatText };
}

/** Undo and redo everything, asserting the content each way and that the CURSOR stays seated. */
function expectReplay(
  { editor, content }: ReturnType<typeof startEditing>,
  before: string,
  after: string
) {
  const seated = () => {
    expect(editor.getCursor()?.getPlace().isConnected ?? true).toBe(true);
    expect(editor.nav.getFocus()?.isConnected).toBe(true);
  };
  while (editor.canUndo()) editor.undo();
  expect(content()).toBe(before);
  seated();
  while (editor.canRedo()) editor.redo();
  expect(content()).toBe(after);
  seated();
  while (editor.canUndo()) editor.undo();
  expect(content()).toBe(before);
  seated();
}

describe('over an ANCHOR-only selection', () => {
  test.each([
    ['aa', '<ul><li>aa</li></ul>'],
    ['aa bb', '<ul><li>aa bb</li></ul>']
  ])('replace with %s', (text, expected) => {
    // arrange
    const ctx = startEditing('<ul><li></li></ul>');
    ctx.editor.extendPrevious();

    // act
    ctx.editor.getCursor()!.replaceWithText(text);

    // assert
    expect(ctx.content()).toBe(expected);
    expectReplay(ctx, '<ul><li></li></ul>', expected);
  });

  test('typing on after the replacement is one undo step', () => {
    // arrange
    const ctx = startEditing('<ul><li></li></ul>');
    ctx.editor.extendPrevious();
    const cursor = ctx.editor.getCursor()!;
    cursor.replaceWithText('aa');

    // act
    cursor.replaceWithText('aab');
    cursor.replaceWithText('aab cc');

    // assert
    expect(ctx.content()).toBe('<ul><li>aab cc</li></ul>');
    expectReplay(ctx, '<ul><li></li></ul>', '<ul><li>aab cc</li></ul>');
  });

  test('multi-word replacement then typing the last word', () => {
    // arrange
    const ctx = startEditing('<ul><li></li></ul>');
    ctx.editor.extendPrevious();
    const cursor = ctx.editor.getCursor()!;
    cursor.replaceWithText('aa bb');

    // act
    cursor.replaceWithText('bbb');

    // assert
    expect(ctx.content()).toBe('<ul><li>aa bbb</li></ul>');
    expectReplay(ctx, '<ul><li></li></ul>', '<ul><li>aa bbb</li></ul>');
  });

  test('then a new sibling before', () => {
    // arrange
    const ctx = startEditing('<ul><li></li></ul>');
    ctx.editor.extendPrevious();
    ctx.editor.getCursor()!.replaceWithText('aa bb');
    ctx.editor.exitEditing();

    // act
    const inserted = ctx.editor.focusOps.insertNewBefore({ tagName: 'li' });

    // assert
    expect(inserted).toBe(true);
    expect(ctx.content()).toBe('<ul><li></li><li>aa bb</li></ul>');
    expectReplay(ctx, '<ul><li></li></ul>', '<ul><li></li><li>aa bb</li></ul>');
  });
});

describe('over a TOKEN selection', () => {
  test.each([
    ['x', '<p>x three</p>'],
    ['x y', '<p>x y three</p>']
  ])('first two of three with %s', (text, expected) => {
    // arrange
    const ctx = startEditing('<p>one two three</p>');
    ctx.editor.extendNext();

    // act
    ctx.editor.getCursor()!.replaceWithText(text);

    // assert
    expect(ctx.content()).toBe(expected);
    expectReplay(ctx, '<p>one two three</p>', expected);
  });

  test.each([
    ['x', '<p>one x</p>'],
    ['x y', '<p>one x y</p>']
  ])('last two of three with %s leaves no trailing space', (text, expected) => {
    // arrange
    const ctx = startEditing('<p>one two three</p>');
    ctx.editor.getCursor()!.moveNext();
    ctx.editor.extendNext();

    // act
    ctx.editor.getCursor()!.replaceWithText(text);

    // assert
    expect(ctx.content()).toBe(expected);
    expectReplay(ctx, '<p>one two three</p>', expected);
  });

  test('whole line, then typing on', () => {
    // arrange
    const ctx = startEditing('<p>one two</p>');
    const cursor = ctx.editor.getCursor()!;
    ctx.editor.extendNext();

    // act
    cursor.replaceWithText('x');
    cursor.replaceWithText('xy');
    cursor.replaceWithText('xy z');

    // assert
    expect(ctx.content()).toBe('<p>xy z</p>');
    expectReplay(ctx, '<p>one two</p>', '<p>xy z</p>');
  });

  test.each([
    ['last two', 'x', '<p>one two three</p>', 2, '<p>one x</p>'],
    ['middle two', 'x', '<p>one two three four</p>', 2, '<p>one x four</p>'],
    ['middle two', 'aa bb', '<p>one two three four</p>', 2, '<p>one aa bb four</p>'],
    ['first two', 'x', '<p>one two three</p>', 1, '<p>x three</p>']
  ])('backward over %s with %s', (_, text, before, start, expected) => {
    // arrange
    const ctx = startEditing(before);
    for (let i = 0; i < start; i++) ctx.editor.getCursor()!.moveNext();
    ctx.editor.extendPrevious();

    // act
    ctx.editor.getCursor()!.replaceWithText(text);

    // assert
    expect(ctx.content()).toBe(expected);
    expectReplay(ctx, before, expected);
  });

  test.each([
    ['x', '<p>one x four</p>'],
    ['aa bb', '<p>one aa bb four</p>']
  ])('forward over middle two with %s', (text, expected) => {
    // arrange
    const ctx = startEditing('<p>one two three four</p>');
    ctx.editor.getCursor()!.moveNext();
    ctx.editor.extendNext();

    // act
    ctx.editor.getCursor()!.replaceWithText(text);

    // assert
    expect(ctx.content()).toBe(expected);
    expectReplay(ctx, '<p>one two three four</p>', expected);
  });
});

describe('over a selection leaving an INLINE_FLOW', () => {
  const em = (text: string) => `<em style="${inlineStyleHackVal}">${text}</em>`;

  test.each([
    ['forward', 1, 'extendNext'],
    ['backward', 2, 'extendPrevious']
  ] as const)('%s keeps the space after it', (_, start, extend) => {
    // arrange
    const before = `<p>one ${em('two')} three four</p>`;
    const expected = `<p>one ${em('x')} four</p>`;
    const ctx = startEditing(before);
    for (let i = 0; i < start; i++) ctx.editor.getCursor()!.moveNext();
    ctx.editor[extend]();

    // act
    ctx.editor.getCursor()!.replaceWithText('x');

    // assert
    expect(ctx.content()).toBe(expected);
    expectReplay(ctx, before, expected);
  });

  test.each([
    ['before punctuation', `<p>one ${em('two')}.</p>`, '<p>x.</p>'],
    ['at the end', `<p>one ${em('two')}</p>`, '<p>x</p>'],
    ['before a word', `<p>one ${em('two')} three</p>`, '<p>x three</p>'],
    ['partway', `<p>one ${em('two three')}</p>`, `<p>x ${em('three')}</p>`]
  ])('from outside it, %s', (_, before, expected) => {
    // arrange
    const ctx = startEditing(before);
    ctx.editor.extendNext();

    // act
    ctx.editor.getCursor()!.replaceWithText('x');

    // assert
    expect(ctx.content()).toBe(expected);
    expectReplay(ctx, before, expected);
  });

  test('flush before punctuation stays flush', () => {
    // arrange
    const before = `<p>${em('one two')}.</p>`;
    const expected = `<p>${em('x')}.</p>`;
    const ctx = startEditing(before);
    ctx.editor.getCursor()!.moveNext();
    ctx.editor.extendNext();

    // act
    ctx.editor.getCursor()!.replaceWithText('x');

    // assert
    expect(ctx.content()).toBe(expected);
    expectReplay(ctx, before, expected);
  });
});
