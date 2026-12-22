import { Controller } from '@oneput/oneput';
import { describe, expect, test, vi } from 'vitest';
import type { Cursor } from '../../cursor/Cursor.js';
import { Editor } from '../../editor/Editor.js';
import type { EditorError } from '../../editor/index.js';
import { PatchElement } from '../../editor/lib/ops/PatchElement.js';
import { RemoveElement } from '../../editor/lib/ops/RemoveElement.js';
import { byId, findTokenByText, frag, inlineStyleHackVal, makeRoot, p } from '../../test/util.js';

const original = '<p id="p1">one two three</p><p id="p2">other</p>';

function setup() {
  const doc = makeRoot(frag(p({ id: 'p1' }, 'one two three'), p({ id: 'p2' }, 'other')));
  const editor = Editor.createNull({ document: doc, userInput: Controller.createNull().input });
  editor.start();
  const errors: EditorError[] = [];
  editor.eventsEmitter.subscribe({ onError: (error) => errors.push(error) });
  const p1 = byId(doc, 'p1');
  const two = findTokenByText(p1, 'two');
  editor.enterEditing(two);
  return { doc, editor, errors, p1, two, cursor: editor.getCursor()! };
}

/** Leave editing and run the background cleanup on every LINE. */
function parkAll(editor: Editor): void {
  editor.exitEditing();
  while (editor.state.tokenizer.getDetokenizer().cleanupOne(() => false));
  expect(editor.state.document.root.querySelector('.jsed-token:not(.jsed-deleted)')).toBeNull();
}

/** Moving FOCUS can leave an empty class attribute. */
function toHTML(editor: Editor): string {
  return editor.serialize().replace(/ class=""/g, '');
}

describe('undo and redo after background cleanup', () => {
  test.each<[string, (cursor: Cursor) => void]>([
    ['replace', (cursor) => cursor.replaceWithText('new')],
    ['replace with foo.bar baz', (cursor) => cursor.replaceWithText('foo.bar baz')],
    ['insert before', (cursor) => cursor.insertTextBefore('foo.bar baz')],
    ['insert after', (cursor) => cursor.insertTextAfter('foo.bar baz')],
    ['delete', (cursor) => cursor.delete()],
    ['split', (cursor) => cursor.splitAtToken()],
    ['wrap', (cursor) => cursor.wrap('em')],
    [
      'wrap selection',
      (cursor) => {
        cursor.extendNext();
        cursor.wrap('em');
      }
    ],
    [
      'delete selection',
      (cursor) => {
        cursor.extendNext();
        cursor.delete();
      }
    ],
    [
      'replace selection',
      (cursor) => {
        cursor.extendNext();
        cursor.replaceWithText('foo.bar baz');
      }
    ]
  ])('%s', (_, edit) => {
    // arrange
    const { editor, errors, cursor } = setup();
    edit(cursor);
    const edited = toHTML(editor);
    expect(edited).not.toBe(original);

    for (let round = 0; round < 2; round++) {
      // act
      parkAll(editor);
      editor.undo();

      // assert
      expect(toHTML(editor)).toBe(original);

      // act
      parkAll(editor);
      editor.redo();

      // assert
      expect(toHTML(editor)).toBe(edited);
    }
    expect(errors).toEqual([]);

    editor.destroy();
  });

  test('kept space', () => {
    // arrange
    const doc = makeRoot(p({ id: 'p1' }, 'abc.def'));
    const editor = Editor.createNull({ document: doc, userInput: Controller.createNull().input });
    editor.start();
    editor.enterEditing(findTokenByText(doc.root, '.'));
    editor.getCursor()!.setInsertState('CURSOR_INSERT_AFTER');
    editor.moveNext();
    expect(toHTML(editor)).toBe('<p id="p1">abc. def</p>');

    // act
    parkAll(editor);
    editor.undo();

    // assert
    expect(toHTML(editor)).toBe('<p id="p1">abc.def</p>');

    // act
    parkAll(editor);
    editor.redo();

    // assert
    expect(toHTML(editor)).toBe('<p id="p1">abc. def</p>');

    editor.destroy();
  });

  test('replay keeps to the tokenized LINE limit', () => {
    // arrange
    vi.useFakeTimers();
    try {
      const ids = ['p1', 'p2', 'p3', 'p4'];
      const doc = makeRoot(frag(...ids.map((id) => p({ id }, 'one two'))));
      const editor = Editor.createNull({ document: doc, userInput: Controller.createNull().input });
      editor.start();
      editor.enterEditing();
      editor.getCursor()!.replaceWithText('new');
      editor.exitEditing();
      for (const id of ids.slice(1)) editor.nav.FOCUS(byId(doc, id));
      vi.runAllTimers();
      const tokenized = () => ids.filter((id) => byId(doc, id).querySelector('.jsed-token'));
      expect(tokenized()).toEqual(['p2', 'p3', 'p4']);

      // act
      editor.undo();
      expect(tokenized()).toEqual(ids);
      vi.runAllTimers();

      // assert
      expect(byId(doc, 'p1').textContent).toBe('one two');
      expect(tokenized()).toEqual(['p1', 'p3', 'p4']);

      editor.destroy();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('PatchElement parks what it replaces', () => {
  const patchedHTML = '<p id="p1">patched</p><p id="p2">other</p>';

  function patch(editor: Editor, element: HTMLElement, text = 'patched'): boolean {
    const children = document.createDocumentFragment();
    children.append(text);
    const record = PatchElement.run(editor.state, element, { children });
    editor.state.history.record(record);
    return !!record;
  }

  test('undo patch, then the edit before it', () => {
    // arrange
    const { editor, cursor, p1 } = setup();
    cursor.replaceWithText('new');
    expect(patch(editor, p1)).toBe(true);
    expect(toHTML(editor)).toBe(patchedHTML);

    // act
    editor.undo();
    editor.undo();

    // assert
    expect(toHTML(editor)).toBe(original);

    editor.destroy();
  });

  test('edit and patch in one transaction', () => {
    // arrange
    const { editor, errors, cursor, p1 } = setup();
    const committed = editor.transaction({ undoable: true }, () => {
      cursor.replaceWithText('new');
      return patch(editor, p1);
    });
    expect(committed).toBe(true);
    expect(toHTML(editor)).toBe(patchedHTML);

    // act
    editor.undo();

    // assert
    expect(toHTML(editor)).toBe(original);

    // act
    editor.redo();

    // assert
    expect(toHTML(editor)).toBe(patchedHTML);
    expect(errors).toEqual([]);

    editor.destroy();
  });

  test('edit, unchanged patch and removal in one transaction', () => {
    // arrange
    const { editor, errors, cursor, p1 } = setup();
    editor.transaction({ undoable: true }, () => {
      cursor.replaceWithText('new');
      expect(patch(editor, p1, 'one new three')).toBe(false);
      editor.state.history.record(RemoveElement.run(editor.state, p1));
      return true;
    });
    const removed = '<p id="p2">other</p>';
    expect(toHTML(editor)).toBe(removed);

    for (let round = 0; round < 2; round++) {
      // act
      editor.undo();

      // assert
      expect(toHTML(editor)).toBe(original);

      // act
      editor.redo();

      // assert
      expect(toHTML(editor)).toBe(removed);
    }
    expect(errors).toEqual([]);

    editor.destroy();
  });

  const opaque = `<span class="katex" style="${inlineStyleHackVal}">x</span>`;

  test.each([
    {
      name: 'after',
      insertState: 'CURSOR_INSERT_AFTER' as const,
      move: (editor: Editor) => editor.moveNext(),
      before: `${opaque}abc`,
      spaced: `${opaque} abc`
    },
    {
      name: 'before',
      insertState: 'CURSOR_INSERT_BEFORE' as const,
      move: (editor: Editor) => editor.movePrevious(),
      before: `abc${opaque}`,
      spaced: `abc ${opaque}`
    }
  ])('space kept $name an INLINE_OPAQUE, then patch', ({ insertState, move, before, spaced }) => {
    // arrange
    const doc = makeRoot(p({ id: 'p1' }, before));
    const editor = Editor.createNull({ document: doc, userInput: Controller.createNull().input });
    editor.start();
    const errors: EditorError[] = [];
    editor.eventsEmitter.subscribe({ onError: (error) => errors.push(error) });
    const p1 = byId(doc, 'p1');
    editor.enterEditing(p1);
    editor.getCursor()!.place(p1.querySelector<HTMLElement>('.katex')!);
    editor.getCursor()!.setInsertState(insertState);
    editor.transaction({ undoable: true }, () => {
      move(editor);
      expect(toHTML(editor)).toBe(`<p id="p1">${spaced}</p>`);
      return patch(editor, p1);
    });
    const patched = '<p id="p1">patched</p>';
    expect(toHTML(editor)).toBe(patched);

    for (let round = 0; round < 2; round++) {
      // act
      editor.undo();

      // assert
      expect(toHTML(editor)).toBe(`<p id="p1">${before}</p>`);

      // act
      parkAll(editor);
      editor.redo();

      // assert
      expect(toHTML(editor)).toBe(patched);
    }
    expect(errors).toEqual([]);

    editor.destroy();
  });

  test('transaction rollback', () => {
    // arrange
    const { editor, cursor, p1 } = setup();

    // act
    editor.transaction({ undoable: true }, () => {
      cursor.replaceWithText('new');
      expect(patch(editor, p1)).toBe(true);
      expect(toHTML(editor)).toBe(patchedHTML);
      return false;
    });

    // assert
    expect(toHTML(editor)).toBe(original);

    editor.destroy();
  });
});

describe('parked text changed by something else', () => {
  test('undo: refuses every time, keeps the change and the record', () => {
    // arrange
    const { editor, errors, cursor, p1 } = setup();
    cursor.replaceWithText('new');
    parkAll(editor);
    (p1.firstChild as Text).data = 'external';

    // act
    editor.undo();
    editor.undo();

    // assert
    expect(errors).toEqual([{ type: 'stale-tokens' }, { type: 'stale-tokens' }]);
    expect(p1.textContent).toBe('external');
    expect(editor.canUndo()).toBe(true);
    expect(editor.canRedo()).toBe(false);

    editor.destroy();
  });

  test('undo: refuses when the text was moved outside the editor', () => {
    // arrange
    const { doc, editor, errors, cursor, p1 } = setup();
    cursor.replaceWithText('new');
    parkAll(editor);
    const outside = document.createElement('div');
    doc.root.after(outside);
    const text = p1.firstChild!;
    outside.append(text);

    // act
    editor.undo();

    // assert
    expect(errors).toEqual([{ type: 'stale-tokens' }]);
    expect(outside.childNodes).toHaveLength(1);
    expect(outside.firstChild).toBe(text);
    expect(outside.innerHTML).toBe('one new three');
    expect(editor.canUndo()).toBe(true);
    expect(editor.canRedo()).toBe(false);

    editor.destroy();
  });

  test('undo: refuses when a live LINE was moved outside the editor', () => {
    // arrange
    const { doc, editor, errors, cursor, p1 } = setup();
    cursor.replaceWithText('new');
    editor.exitEditing();
    expect(p1.querySelector('.jsed-token')).not.toBeNull();
    const outside = document.createElement('div');
    doc.root.after(outside);
    outside.append(p1);
    const before = outside.innerHTML;

    // act
    editor.undo();

    // assert
    expect(errors).toEqual([{ type: 'stale-tokens' }]);
    expect(outside.innerHTML).toBe(before);
    expect(editor.canUndo()).toBe(true);
    expect(editor.canRedo()).toBe(false);

    editor.destroy();
  });

  test('redo: refuses after the LINE is tokenized again', () => {
    // arrange
    const { editor, errors, cursor, p1 } = setup();
    cursor.replaceWithText('new');
    editor.undo();
    parkAll(editor);
    (p1.firstChild as Text).data = 'external';
    editor.enterEditing(p1);

    // act
    editor.redo();

    // assert
    expect(errors).toEqual([{ type: 'stale-tokens' }]);
    expect(p1.textContent).toBe('external');
    expect(editor.canRedo()).toBe(true);

    editor.destroy();
  });

  test('transaction rollback: reports and keeps the change', () => {
    // arrange
    const { editor, errors, cursor, p1 } = setup();

    // act
    editor.transaction({ undoable: true }, () => {
      cursor.replaceWithText('new');
      parkAll(editor);
      (p1.firstChild as Text).data = 'external';
      return false;
    });

    // assert
    expect(errors).toEqual([{ type: 'stale-tokens' }]);
    expect(p1.textContent).toBe('external');
    expect(editor.canUndo()).toBe(false);

    editor.destroy();
  });
});
