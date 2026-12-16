import { describe, expect, test } from 'vitest';
import { Controller } from '@oneput/oneput';
import { Editor } from '../../Editor.js';
import { JsedDocument } from '../../../JsedDocument.js';

/** Build a document with one `p#id` line, alongside any other roots in the body. */
function makeLineDoc(id: string, content: string): { doc: JsedDocument; line: HTMLElement } {
  const root = document.createElement('div');
  const line = document.createElement('p');
  line.id = id;
  line.textContent = content;
  root.append(line);
  document.body.append(root);
  return { doc: JsedDocument.createNull(root, { anchorize: false }), line };
}

/** B owns the shared input; A is editing but detached. */
async function createFixture() {
  const userInput = Controller.createNull().input;
  document.body.replaceChildren();
  const { doc: docA, line: lineA } = makeLineDoc('a', 'foo');
  const { doc: docB, line: lineB } = makeLineDoc('b', 'bar');
  const a = Editor.createNull({ document: docA, userInput });
  const b = Editor.createNull({ document: docB, userInput });
  a.enterEditing(lineA);
  await userInput.selectAll();
  a.detachInput();
  b.enterEditing(lineB);
  await userInput.selectAll();
  return { userInput, a, b, docA, docB };
}

const text = (doc: { root: HTMLElement }) => doc.root.textContent;

describe('Editor detachInput / attachInput', () => {
  test('detached A ignores typing; B gets it', async () => {
    // arrange
    const { userInput, a, b, docA, docB } = await createFixture();
    const before = a.serialize();

    // act
    await userInput.typeText('x');

    // assert
    expect(text(docB)).toBe('x');
    expect(text(docA)).toBe('foo');
    expect(a.serialize()).toBe(before);
    expect(a.isEditing()).toBe(true);
    a.destroy();
    b.destroy();
  });

  test('detached A keeps undo stack; re-attach restores input', async () => {
    // arrange
    const { userInput, a, b, docA, docB } = await createFixture();
    b.detachInput();
    a.attachInput();
    await userInput.selectAll();

    // act
    await userInput.typeText('y');

    // assert
    expect(text(docA)).toBe('y');
    expect(text(docB)).toBe('bar');
    expect(a.canUndo()).toBe(true);
    a.destroy();
    b.destroy();
  });

  test('undo stack survives detach', async () => {
    // arrange
    const { userInput, a, b } = await createFixture();
    b.detachInput();
    a.attachInput();
    await userInput.selectAll();
    await userInput.typeText('y');

    // act
    a.detachInput();

    // assert
    expect(a.canUndo()).toBe(true);
    a.destroy();
    b.destroy();
  });

  test('suspend(false) while detached stays inactive', async () => {
    // arrange
    const { userInput, a, b, docA } = await createFixture();
    b.suspend(true);

    // act
    a.suspend(true);
    a.suspend(false);
    await userInput.typeText('x');

    // assert
    expect(text(docA)).toBe('foo');
    expect(a.state.isInputDetached).toBe(true);
    a.destroy();
    b.destroy();
  });

  test('attachInput while suspended stays suspended until suspend(false)', async () => {
    // arrange
    const { userInput, a, b, docA } = await createFixture();
    b.detachInput();
    a.suspend(true);

    // act
    a.attachInput();
    await userInput.typeText('x');

    // assert
    expect(text(docA)).toBe('foo');

    // act
    a.suspend(false);
    await userInput.selectAll();
    await userInput.typeText('z');

    // assert
    expect(text(docA)).toBe('z');
    a.destroy();
    b.destroy();
  });

  test('detach and attach are idempotent', async () => {
    // arrange
    const { userInput, a, b, docA, docB } = await createFixture();

    // act
    a.detachInput();
    await userInput.typeText('x');
    b.detachInput();
    a.attachInput();
    a.attachInput();
    await userInput.selectAll();
    await userInput.typeText('y');

    // assert
    expect(text(docB)).toBe('x');
    expect(text(docA)).toBe('y');
    a.destroy();
    b.destroy();
  });

  test('destroy while detached; attach after destroy is a no-op', async () => {
    // arrange
    const { userInput, a, b, docB } = await createFixture();

    // act
    a.destroy();
    a.attachInput();
    await userInput.typeText('x');

    // assert
    expect(a.state.isInputDetached).toBe(true);
    expect(text(docB)).toBe('x');
    b.destroy();
  });

  test('detached setReadOnly leaves B input untouched', async () => {
    // arrange
    const { userInput, a, b } = await createFixture();

    // act
    a.setReadOnly(true);

    // assert
    expect(a.isEditing()).toBe(false);
    expect(await userInput.getRange()).toEqual([0, 3]);
    await userInput.typeText('x');
    expect(text(b.state.document)).toBe('x');
    a.destroy();
    b.destroy();
  });

  test('caret kept across detach/attach', async () => {
    // arrange
    const { userInput, a, b, docA } = await createFixture();
    b.detachInput();
    a.attachInput();
    await Promise.resolve();
    await userInput.setCaret(1);
    a.detachInput();
    b.attachInput();
    await userInput.selectAll();
    await userInput.typeText('q');
    b.detachInput();

    // act
    a.attachInput();
    await Promise.resolve();
    await userInput.typeText('z');

    // assert
    expect(text(docA)).toBe('fzoo');
    a.destroy();
    b.destroy();
  });

  test('rapid attach/detach skips pending selection', async () => {
    // arrange
    const { userInput, a, b } = await createFixture();

    // act
    a.attachInput();
    a.detachInput();
    await Promise.resolve();
    await Promise.resolve();

    // assert
    expect(await userInput.getRange()).toEqual([3, 3]);
    a.destroy();
    b.destroy();
  });

  test('view-mode attach clears input', async () => {
    // arrange
    const { userInput, a, b } = await createFixture();
    a.exitEditing();
    b.detachInput();
    await userInput.setInputValue('leftover');

    // act
    a.attachInput();
    await Promise.resolve();

    // assert
    expect(await userInput.getRange()).toEqual([0, 0]);
    await userInput.typeText('k');
    expect(text(a.state.document)).toBe('foo');
    a.destroy();
    b.destroy();
  });

  test('undo restores A text after reattach', async () => {
    // arrange
    const { userInput, a, b, docA } = await createFixture();
    b.detachInput();
    a.attachInput();
    await Promise.resolve();
    await userInput.selectAll();
    await userInput.typeText('y');
    a.detachInput();
    b.attachInput();
    await userInput.selectAll();
    await userInput.typeText('q');
    b.detachInput();
    a.attachInput();

    // act
    a.undo();

    // assert
    expect(text(docA)).toBe('foo');
    a.destroy();
    b.destroy();
  });
});
