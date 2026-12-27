import { Controller } from '@oneput/oneput';
import { describe, expect, test } from 'vitest';
import { Editor } from '../../../../editor/Editor.js';
import { EditorState } from '../../../../editor/lib/EditorState.js';
import { removeArtifacts } from '../../../../lib/ops/document.js';
import { makeRoot } from '../../../../test/util.js';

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
  return { editor, content, root: doc.root };
}

/** Undo all, redo all, undo all, asserting content each way. */
function expectReplay(
  { editor, content }: ReturnType<typeof startEditing>,
  before: string,
  after: string
) {
  while (editor.canUndo()) editor.undo();
  expect(content()).toBe(before);
  while (editor.canRedo()) editor.redo();
  expect(content()).toBe(after);
  while (editor.canUndo()) editor.undo();
  expect(content()).toBe(before);
}

describe('WrapLineSibling replay', () => {
  test('type, wrap, type words', () => {
    // arrange
    const ctx = startEditing('<p></p>');
    const cursor = ctx.editor.getCursor()!;
    cursor.replaceWithText('x');
    cursor.wrap('strong');

    // act
    cursor.replaceWithText('xx yy');

    // assert
    expect(ctx.content()).toBe('<p><strong>xx yy</strong></p>');
    expectReplay(ctx, '<p></p>', '<p><strong>xx yy</strong></p>');
  });

  test('wrap, insert before', () => {
    // arrange
    const ctx = startEditing('<p>aa</p>');
    const cursor = ctx.editor.getCursor()!;
    cursor.wrap('strong');

    // act
    cursor.insertTextBefore('bb');

    // assert
    const after = ctx.content();
    expect(after).toContain('bb');
    expectReplay(ctx, '<p>aa</p>', after);
  });
});

describe('WrapSelection replay', () => {
  test('wrap selection, type words', () => {
    // arrange
    const ctx = startEditing('<p>aa bb</p>');
    ctx.editor.extendNext();
    ctx.editor.extendNext();
    const cursor = ctx.editor.getCursor()!;
    cursor.wrap('strong');

    // act
    cursor.replaceWithText('xx yy');

    // assert
    const after = ctx.content();
    expect(after).toContain('<strong>');
    expectReplay(ctx, '<p>aa bb</p>', after);
  });

  test('multi-line forward selection wrap undo/redo restores head seat and focus', () => {
    // arrange
    const ctx = startEditing('<p>aa</p><p>bb</p>');
    ctx.editor.extendNext();
    ctx.editor.getCursor()!.wrap('em');
    const expectedSeat = ctx.editor.getCursor()!.getPlace();
    const expectedFocus = ctx.editor.nav.getFocus();
    ctx.editor.undo();

    // act
    ctx.editor.redo();

    // assert
    expect(ctx.editor.getCursor()?.getPlace()).toBe(expectedSeat);
    expect(ctx.editor.nav.getFocus()).toBe(expectedFocus);
    expect(expectedFocus?.tagName.toLowerCase()).toBe('em');
    expect(ctx.content()).toBe('<p><em>aa</em></p><p><em>bb</em></p>');
    expectReplay(ctx, '<p>aa</p><p>bb</p>', '<p><em>aa</em></p><p><em>bb</em></p>');
  });
});

describe('Wrap inside a link', () => {
  test('word with a', () => {
    // arrange
    const ctx = startEditing('<p><a href="#">aa</a></p>');
    const before = ctx.root.innerHTML;

    // act
    const wrapped = ctx.editor.getCursor()!.wrap('a');

    // assert
    expect(wrapped).toBeFalsy();
    expect(ctx.root.innerHTML).toBe(before);
    expect(ctx.editor.canUndo()).toBe(false);
  });

  test.each([
    ['wholly inside', '<p><a href="#">aa bb</a></p>'],
    ['ends inside', '<p>aa <a href="#">bb</a></p>'],
    ['starts inside', '<p><a href="#">aa</a> bb</p>']
  ])('selection %s with a', (_case, html) => {
    // arrange
    const ctx = startEditing(html);
    ctx.editor.extendNext();
    ctx.editor.extendNext();
    const before = ctx.root.innerHTML;

    // act
    const wrapped = ctx.editor.getCursor()!.wrap('a');

    // assert
    expect(wrapped).toBeFalsy();
    expect(ctx.root.innerHTML).toBe(before);
    expect(ctx.editor.canUndo()).toBe(false);
  });

  test.each(['em', 'strong'])('word with %s', (tagName) => {
    // arrange
    const ctx = startEditing('<p><a href="#">aa</a></p>');

    // act
    ctx.editor.getCursor()!.wrap(tagName);

    // assert
    expect(ctx.content()).toBe(`<p><a href="#"><${tagName}>aa</${tagName}></a></p>`);
  });
});
