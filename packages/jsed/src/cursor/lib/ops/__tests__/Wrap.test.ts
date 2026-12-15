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
  return { editor, content };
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
});
