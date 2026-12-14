import { describe, expect, test } from 'vitest';
import { Controller } from '@oneput/oneput';
import { Editor } from '../Editor.js';
import { byId, frag, makeRoot, p } from '../../test/util.js';

function createReadOnlyEditor() {
  const doc = makeRoot(
    frag(p({ id: 'p1' }, 'one'), p({ id: 'p2' }, 'two'), p({ id: 'p3' }, 'three'))
  );
  const editor = Editor.createNull({
    document: doc,
    userInput: Controller.createNull().input,
    readOnly: true
  });
  let documentChanges = 0;
  editor.eventsEmitter.subscribe({
    onDocumentChange: () => {
      documentChanges += 1;
    }
  });
  editor.start();
  return { doc, editor, documentChanges: () => documentChanges };
}

describe('Editor readOnly', () => {
  test('exposes readOnly, defaults to false', () => {
    // arrange
    const doc = makeRoot(p({ id: 'p1' }, 'one'));

    // act
    const editor = Editor.createNull({ document: doc, userInput: Controller.createNull().input });

    // assert
    expect(editor.readOnly).toBe(false);
    expect(createReadOnlyEditor().editor.readOnly).toBe(true);
  });

  test('focus navigation works', () => {
    // arrange
    const { doc, editor } = createReadOnlyEditor();
    const [p1, p2, p3] = ['p1', 'p2', 'p3'].map((id) => byId(doc, id));
    editor.nav.FOCUS(p1);

    // act & assert
    editor.moveDown();
    expect(editor.nav.getFocus()).toBe(p2);
    editor.moveDown();
    expect(editor.nav.getFocus()).toBe(p3);
    editor.moveUp();
    expect(editor.nav.getFocus()).toBe(p2);
    editor.moveUp();
    expect(editor.nav.getFocus()).toBe(p1);
    editor.nav.FOCUS(doc.root);
    editor.moveNext();
    expect(editor.nav.getFocus()).toBe(p1);
    editor.movePrevious();
    expect(editor.nav.getFocus()).toBe(doc.root);
    expect(editor.isEditing()).toBe(false);
  });

  test('editing entry points refuse', () => {
    // arrange
    const { doc, editor, documentChanges } = createReadOnlyEditor();
    editor.nav.FOCUS(byId(doc, 'p1'));
    const before = doc.root.innerHTML;

    // act
    const entered = editor.enterEditing();
    const enter = editor.handleEnter();
    editor.handleDelete();

    // assert
    expect(entered._unsafeUnwrapErr()).toEqual({ type: 'read-only' });
    expect(enter._unsafeUnwrapErr()).toEqual({ type: 'read-only' });
    expect(editor.getCursor()).toBeUndefined();
    expect(doc.root.innerHTML).toBe(before);
    expect(documentChanges()).toBe(0);
  });

  test('focusOps, undo and redo are no-ops', () => {
    // arrange
    const { doc, editor, documentChanges } = createReadOnlyEditor();
    const p1 = byId(doc, 'p1');
    editor.nav.FOCUS(p1);
    const before = doc.root.innerHTML;

    // act
    const results = [
      editor.focusOps.insertNewBefore({ tagName: 'p' }),
      editor.focusOps.insertNewAfter({ tagName: 'p' }),
      editor.focusOps.appendNew({ tagName: 'span' }),
      editor.focusOps.patchElement(p1, { attributes: { title: 'x' } }),
      editor.focusOps.removeElement(p1),
      editor.focusOps.delete(),
      editor.focusOps.copy(),
      editor.focusOps.pasteBefore(),
      editor.focusOps.pasteAfter(),
      editor.focusOps.pasteAppend(),
      editor.focusOps.space.insertSpaceBeforeTag(),
      editor.focusOps.space.removeSpaceBeforeTag(),
      editor.focusOps.space.insertSpaceAfterTag(),
      editor.focusOps.space.removeSpaceAfterTag(),
      editor.focusOps.anchor.insertBeforeFocus(),
      editor.focusOps.anchor.insertAfterFocus(),
      editor.focusOps.anchor.removeBeforeFocus(),
      editor.focusOps.anchor.removeAfterFocus(),
      editor.focusOps.anchor.insertInFocus()
    ];
    editor.undo();
    editor.redo();

    // assert
    expect(results.every((r) => r === false)).toBe(true);
    expect(editor.focusOps.canCopy()).toBe(false);
    expect(p1.classList.contains('jsed-marching-ants')).toBe(false);
    expect(editor.focusOps.canDelete()).toBe(false);
    expect(editor.focusOps.canInsertAfter()).toBe(false);
    expect(doc.root.innerHTML).toBe(before);
    expect(editor.getCursor()).toBeUndefined();
    expect(documentChanges()).toBe(0);
  });

  test('second click on focus keeps navigating', () => {
    // arrange
    const { doc, editor } = createReadOnlyEditor();
    const p1 = byId(doc, 'p1');
    editor.nav.FOCUS(p1);

    // act
    p1.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));

    // assert
    expect(editor.nav.getFocus()).toBe(p1);
    expect(editor.isEditing()).toBe(false);
  });
});
