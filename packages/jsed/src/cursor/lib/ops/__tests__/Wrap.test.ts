import { Controller } from '@oneput/oneput';
import { describe, expect, test } from 'vitest';
import { Editor } from '../../../../editor/Editor.js';
import { EditorState } from '../../../../editor/lib/EditorState.js';
import { removeArtifacts } from '../../../../lib/ops/document.js';
import { makeRoot } from '../../../../test/util.js';

/** An editor in edit mode on the first seat of the focused FOCUSABLE. */
function startEditing(html: string, uniqueAttributes?: readonly string[]) {
  const doc = makeRoot(html);
  const editor = new Editor(
    EditorState.createNull({
      document: doc,
      userInput: Controller.createNull().input,
      uniqueAttributes
    })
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

describe('Wrap with attributes', () => {
  test.each([
    ['word', '<p>aa</p>', 0, '<p><a data-idable-ref="u1">aa</a></p>'],
    ['selection', '<p>aa bb</p>', 1, '<p><a data-idable-ref="u1">aa bb</a></p>']
  ])('%s', (_case, html, extend, after) => {
    // arrange
    const ctx = startEditing(html);
    for (let i = 0; i < extend; i++) ctx.editor.extendNext();

    // act
    ctx.editor.getCursor()!.wrap('a', { 'data-idable-ref': 'u1' });

    // assert
    expect(ctx.content()).toBe(after);
    expectReplay(ctx, html, after);
  });

  test.each([
    ['word', '<p>aa</p>', 0],
    ['selection', '<p>aa bb</p>', 1]
  ])('unsafe attribute, %s', (_case, html, extend) => {
    // arrange
    const ctx = startEditing(html);
    for (let i = 0; i < extend; i++) ctx.editor.extendNext();
    const before = ctx.root.innerHTML;

    // act
    const wrapped = ctx.editor.getCursor()!.wrap('a', { href: 'javascript:x()' });

    // assert
    expect(wrapped).toBeFalsy();
    expect(ctx.root.innerHTML).toBe(before);
    expect(ctx.editor.canUndo()).toBe(false);
  });
});

describe('Wrap several elements with attributes', () => {
  test.each([
    ['id', { id: 'x' }],
    ['upper case id', { ID: 'x' }],
    ['host unique attribute', { 'data-idable': 'x' }],
    ['internal class', { class: 'jsed-deleted' }]
  ])('refused: %s', (_case, attributes: Record<string, string>) => {
    // arrange
    const ctx = startEditing('<p>one <em>two three</em></p>', ['data-idable']);
    ctx.editor.extendNext();
    const cursor = ctx.editor.getCursor()!;
    const before = ctx.root.innerHTML;

    // act
    const can = cursor.canWrap('strong', { attributes });
    const wrapped = cursor.wrap('strong', attributes);

    // assert
    expect(can).toBe(false);
    expect(wrapped).toBeFalsy();
    expect(ctx.root.innerHTML).toBe(before);
    expect(ctx.editor.canUndo()).toBe(false);
  });

  test('refused without a tag', () => {
    // arrange
    const ctx = startEditing('<p>one <em>two three</em></p>');
    ctx.editor.extendNext();

    // act
    const result = ctx.editor.getCursor()!.canWrap(undefined, { attributes: { id: 'x' } });

    // assert
    expect(result).toBe(false);
  });

  test.each([
    ['shared attribute', '<p>one <em>two three</em></p>', { title: 'x' }, 2],
    ['unique attribute, one element', '<p>aa bb</p>', { id: 'x' }, 1]
  ])('allowed: %s', (_case, html, attributes: Record<string, string>, count) => {
    // arrange
    const ctx = startEditing(html);
    ctx.editor.extendNext();
    const cursor = ctx.editor.getCursor()!;

    // act
    const can = cursor.canWrap('strong', { attributes });
    cursor.wrap('strong', attributes);

    // assert
    expect(can).toBe(true);
    expect(ctx.root.querySelectorAll('strong')).toHaveLength(count);
  });
});

describe('canWrap single element', () => {
  test.each([
    ['word', '<p>aa</p>', 0, true],
    ['selection in one parent', '<p>aa bb</p>', 1, true],
    ['word in link', '<p><a href="#">aa</a></p>', 0, false],
    ['selection in link', '<p><a href="#">aa bb</a></p>', 1, false],
    ['crosses inline boundary', '<p>one <em>two three</em></p>', 1, false],
    ['crosses blocks', '<p>aa</p><p>bb</p>', 1, false]
  ])('%s', (_case, html, extend, expected) => {
    // arrange
    const ctx = startEditing(html);
    for (let i = 0; i < extend; i++) ctx.editor.extendNext();

    // act
    const result = ctx.editor.getCursor()!.canWrap('a', { singleElement: true });

    // assert
    expect(result).toBe(expected);
  });

  test('crossing selection, without the option', () => {
    // arrange
    const ctx = startEditing('<p>one <em>two three</em></p>');
    ctx.editor.extendNext();

    // act
    const result = ctx.editor.getCursor()!.canWrap('a');

    // assert
    expect(result).toBe(true);
  });
});
