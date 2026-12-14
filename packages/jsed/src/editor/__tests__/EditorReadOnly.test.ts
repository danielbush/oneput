import { describe, expect, test } from 'vitest';
import { Controller } from '@oneput/oneput';
import { Editor } from '../Editor.js';
import { byId, frag, makeRoot, p } from '../../test/util.js';

function createEditor({ readOnly = true }: { readOnly?: boolean } = {}) {
  const doc = makeRoot(
    frag(p({ id: 'p1' }, 'one'), p({ id: 'p2' }, 'two'), p({ id: 'p3' }, 'three'))
  );
  const editor = Editor.createNull({
    document: doc,
    userInput: Controller.createNull().input,
    readOnly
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
    expect(createEditor().editor.readOnly).toBe(true);
  });

  test('focus navigation works', () => {
    // arrange
    const { doc, editor } = createEditor();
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

  test('enterEditing and handleEnter refuse', () => {
    // arrange
    const { doc, editor, documentChanges } = createEditor();
    editor.nav.FOCUS(byId(doc, 'p1'));
    const before = doc.root.innerHTML;

    // act
    const entered = editor.enterEditing();
    const enter = editor.handleEnter();

    // assert
    expect(entered._unsafeUnwrapErr()).toEqual({ type: 'read-only' });
    expect(enter._unsafeUnwrapErr()).toEqual({ type: 'read-only' });
    expect(editor.getCursor()).toBeUndefined();
    expect(doc.root.innerHTML).toBe(before);
    expect(documentChanges()).toBe(0);
  });

  test('second click on focus keeps navigating', () => {
    // arrange
    const { doc, editor } = createEditor();
    const p1 = byId(doc, 'p1');
    editor.nav.FOCUS(p1);
    const errors: unknown[] = [];
    editor.eventsEmitter.subscribe({ onError: (err) => errors.push(err) });

    // act
    p1.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));

    // assert
    expect(editor.nav.getFocus()).toBe(p1);
    expect(editor.isEditing()).toBe(false);
    expect(errors).toEqual([]);
  });

  test('setReadOnly(true) exits editing and blocks re-entry', () => {
    // arrange
    const { doc, editor } = createEditor({ readOnly: false });
    editor.nav.FOCUS(byId(doc, 'p1'));
    editor.enterEditing();
    const changes: boolean[] = [];
    editor.eventsEmitter.subscribe({ onReadOnlyChange: (ro) => changes.push(ro) });
    expect(editor.isEditing()).toBe(true);

    // act
    editor.setReadOnly(true);

    // assert
    expect(editor.readOnly).toBe(true);
    expect(editor.isEditing()).toBe(false);
    expect(editor.enterEditing()._unsafeUnwrapErr()).toEqual({ type: 'read-only' });
    expect(changes).toEqual([true]);
  });

  test('setReadOnly(false) re-enables editing', () => {
    // arrange
    const { doc, editor } = createEditor();
    editor.nav.FOCUS(byId(doc, 'p1'));

    // act
    editor.setReadOnly(false);

    // assert
    expect(editor.readOnly).toBe(false);
    expect(editor.enterEditing().isOk()).toBe(true);
    expect(editor.isEditing()).toBe(true);
  });
});
