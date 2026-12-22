import { Controller } from '@oneput/oneput';
import { describe, expect, it } from 'vitest';
import {
  byId,
  findTokenByText,
  identify,
  identifyChildren,
  makeRoot,
  p,
  s,
  t
} from '../../test/util.js';
import { Editor } from '../../editor/Editor.js';
import { EditorState } from '../../editor/lib/EditorState.js';
import type { JsedDocument } from '../../JsedDocument.js';
import {
  isAnchor,
  isDeletedElement,
  JSED_FOCUS_CLASS,
  JSED_FOCUS_SIBLING
} from '../../lib/core/taxonomy.js';
import { removeArtifacts } from '../../lib/ops/document.js';
import { getValue } from '../../lib/ops/token.js';

function createNullEditor(doc: JsedDocument): Editor {
  return Editor.createNull({
    document: doc,
    userInput: Controller.createNull().input
  });
}

function undoAll(editor: Editor): void {
  while (editor.canUndo()) editor.undo();
}

function redoAll(editor: Editor): void {
  while (editor.canRedo()) editor.redo();
}

describe('undo / redo integration', () => {
  it('replays typing multiple words in an empty list item after leaving editing', async () => {
    // arrange
    const originalHTML = '<ul><li></li></ul>';
    const doc = makeRoot(originalHTML);
    const userInput = Controller.createNull().input;
    const editor = Editor.createNull({ document: doc, userInput });
    editor.start();
    const item = doc.root.querySelector('li')!;

    try {
      expect(editor.handleEnter().isOk()).toBe(true);
      const cursor = editor.getCursor()!;
      const seat = cursor.getPlace()!;
      const originalText = seat.firstChild;

      // act
      await userInput.selectRange(0, getValue(seat).length);
      for (const letter of 'ab cd') await userInput.typeText(letter);
      const separator = seat.nextSibling;
      const second = findTokenByText(item, 'cd');
      editor.exitEditing();

      // assert
      expect(editor.serialize()).toBe('<ul><li>ab cd</li></ul>');
      expect(seat.nextSibling).toBe(separator);

      // act & assert
      undoAll(editor);
      expect(editor.serialize()).toBe(originalHTML);
      expect(doc.root.querySelector('li')).toBe(item);
      expect(item.firstChild).toBe(seat);
      expect(seat.firstChild).toBe(originalText);

      redoAll(editor);
      expect(editor.serialize()).toBe('<ul><li>ab cd</li></ul>');
      expect(doc.root.querySelector('li')).toBe(item);
      expect(findTokenByText(item, 'ab')).toBe(seat);
      expect(seat.nextSibling).toBe(separator);
      expect(separator!.nextSibling).toBe(second);

      undoAll(editor);
      expect(editor.serialize()).toBe(originalHTML);
      expect(doc.root.querySelector('li')).toBe(item);
      expect(item.firstChild).toBe(seat);
      expect(seat.firstChild).toBe(originalText);
    } finally {
      editor.destroy();
    }
  });

  it('replays replacing a word with multiple words in a list item after leaving editing', async () => {
    // arrange
    const originalHTML = '<ul><li>one</li></ul>';
    const doc = makeRoot(originalHTML);
    const userInput = Controller.createNull().input;
    const editor = Editor.createNull({ document: doc, userInput });
    editor.start();
    const item = doc.root.querySelector('li')!;

    try {
      editor.enterEditing();
      const cursor = editor.getCursor()!;
      const seat = cursor.getPlace()!;
      const originalText = seat.firstChild;

      // act
      await userInput.selectRange(0, getValue(seat).length);
      for (const letter of 'ab cd') await userInput.typeText(letter);
      const separator = seat.nextSibling;
      const second = findTokenByText(item, 'cd');
      cursor.cancelSelection();
      editor.exitEditing();

      // assert
      expect(editor.serialize()).toBe('<ul><li>ab cd</li></ul>');
      expect(seat.nextSibling).toBe(separator);

      // act & assert
      undoAll(editor);
      expect(editor.serialize()).toBe(originalHTML);
      expect(doc.root.querySelector('li')).toBe(item);
      expect(item.firstChild).toBe(seat);
      expect(seat.firstChild).toBe(originalText);

      redoAll(editor);
      expect(editor.serialize()).toBe('<ul><li>ab cd</li></ul>');
      expect(doc.root.querySelector('li')).toBe(item);
      expect(findTokenByText(item, 'ab')).toBe(seat);
      expect(seat.nextSibling).toBe(separator);
      expect(separator!.nextSibling).toBe(second);

      undoAll(editor);
      expect(editor.serialize()).toBe(originalHTML);
      expect(doc.root.querySelector('li')).toBe(item);
      expect(item.firstChild).toBe(seat);
      expect(seat.firstChild).toBe(originalText);
    } finally {
      editor.destroy();
    }
  });

  it('keeps focus attached when replaying a list item split after leaving editing', () => {
    // arrange
    const originalHTML = '<ul><li></li><li></li></ul>';
    const doc = makeRoot(originalHTML);
    const editor = createNullEditor(doc);
    editor.start();
    const list = doc.root.querySelector('ul')!;
    const firstItem = list.firstElementChild;
    const lastItem = list.lastElementChild;
    const contentDOM = () => {
      const clone = doc.root.cloneNode(true) as HTMLElement;
      for (const element of clone.querySelectorAll('[class]')) {
        element.classList.remove(JSED_FOCUS_CLASS, JSED_FOCUS_SIBLING);
        if (element.classList.length === 0) element.removeAttribute('class');
      }
      return clone;
    };

    try {
      // act
      editor.enterEditing();
      const split = editor.handleEnter();
      editor.moveNext();
      editor.moveUp();
      const inserted = editor.focusOps.insertNewBefore({ tagName: 'p' });
      const editedDOM = contentDOM();
      const editedFocus = editor.nav.getFocus();

      // assert
      expect(split.isOk()).toBe(true);
      expect(editor.serialize()).toBe('<ul><li></li><li></li><li></li></ul>');
      expect(inserted).toBe(false);
      expect(editor.isEditing()).toBe(false);
      expect(editedFocus).toBe(firstItem?.nextElementSibling);

      // act
      while (editor.canUndo()) editor.undo();

      // assert
      const undoneFocus = editor.nav.getFocus();
      expect(doc.root.contains(undoneFocus)).toBe(true);
      expect(undoneFocus?.isConnected).toBe(true);
      expect(undoneFocus).toBe(firstItem);
      expect(editor.serialize()).toBe(originalHTML);
      expect(list.firstElementChild).toBe(firstItem);
      expect(list.lastElementChild).toBe(lastItem);
      expect(editor.canRedo()).toBe(true);

      // act
      while (editor.canRedo()) editor.redo();

      // assert
      expect(contentDOM().isEqualNode(editedDOM)).toBe(true);
      expect(firstItem?.nextElementSibling).toBe(editedFocus);
      const redoneFocus = editor.nav.getFocus();
      expect(redoneFocus).toBe(undoneFocus);
      expect(doc.root.contains(redoneFocus)).toBe(true);
      expect(redoneFocus?.isConnected).toBe(true);
    } finally {
      editor.destroy();
    }
  });

  it('redoes typing in an empty list item after exiting editing and rejecting a paragraph insert', () => {
    // arrange
    const originalHTML = '<ul><li></li></ul>';
    const doc = makeRoot(originalHTML);
    const editor = new Editor(
      EditorState.createNull({ document: doc, userInput: Controller.createNull().input })
    );
    editor.start();
    const focus = editor.nav.getFocus();
    const originalViewDOM = doc.root.cloneNode(true);

    try {
      expect(editor.handleEnter().isOk()).toBe(true);
      const cursor = editor.getCursor()!;
      const seat = cursor.getPlace()!;
      const originalEditingDOM = doc.root.cloneNode(true);

      // act
      cursor.replaceWithText(getValue(seat) + 'x');
      const typedDOM = doc.root.cloneNode(true);
      const typedText = seat.firstChild;
      editor.undo();
      const undoneEditingDOM = doc.root.cloneNode(true);

      // assert
      expect(editor.nav.getFocus()).toBe(focus);
      expect(editor.getCursor()?.getPlace()).toBe(seat);
      expect(editor.canUndo()).toBe(false);
      expect(editor.canRedo()).toBe(true);

      // act
      editor.exitEditing();
      const inserted = editor.focusOps.insertNewBefore({ tagName: 'p' });
      while (editor.canUndo()) editor.undo();
      const undoneViewDOM = doc.root.cloneNode(true);
      const undoneHTML = editor.serialize();

      // assert
      expect(inserted).toBe(false);
      expect(editor.canRedo()).toBe(true);
      expect(editor.nav.getFocus()).toBe(focus);
      expect(editor.getCursor()).toBeUndefined();

      // act
      while (editor.canRedo()) editor.redo();

      // assert
      expect(undoneEditingDOM.isEqualNode(originalEditingDOM)).toBe(true);
      expect(undoneViewDOM.isEqualNode(originalViewDOM)).toBe(true);
      expect(undoneHTML).toBe(originalHTML);
      expect(editor.serialize()).toBe('<ul><li>x</li></ul>');
      expect(editor.nav.getFocus()).toBe(focus);
      expect(editor.getCursor()).toBeUndefined();
      expect(doc.root.contains(seat)).toBe(true);
      expect(seat.firstChild).toBe(typedText);

      // act
      const entered = editor.handleEnter();

      // assert
      expect(entered.isOk()).toBe(true);
      expect(doc.root.isEqualNode(typedDOM)).toBe(true);
      expect(editor.nav.getFocus()).toBe(focus);
      expect(editor.getCursor()?.getPlace()).toBe(seat);
    } finally {
      editor.destroy();
    }
  });

  it('replays two Enter presses in a list item with inline emphasis', () => {
    // arrange
    const style = document.createElement('style');
    style.textContent = 'em { display: inline; }';
    document.head.append(style);
    const originalHTML = '<ul><li><em>one</em></li></ul>';
    const doc = makeRoot(originalHTML);
    const editor = createNullEditor(doc);

    try {
      editor.start();

      // act
      const entered = editor.handleEnter();
      const originalFocus = editor.nav.getFocus();
      const originalCursor = editor.getCursor()?.getPlace() ?? null;
      const originalDOM = doc.root.innerHTML;
      const split = editor.handleEnter();
      const splitFocus = editor.nav.getFocus();
      const splitCursor = editor.getCursor()?.getPlace() ?? null;
      const splitDOM = doc.root.innerHTML;

      // assert
      expect(entered.isOk()).toBe(true);
      expect(split.isOk()).toBe(true);
      expect(editor.serialize()).toBe('<ul><li></li><li><em>one</em></li></ul>');
      expect(isAnchor(originalCursor)).toBe(true);
      expect(isAnchor(splitCursor)).toBe(true);
      expect(splitCursor).not.toBe(originalCursor);
      expect(editor.canUndo()).toBe(true);

      // act
      while (editor.canUndo()) editor.undo();

      // assert
      expect(editor.serialize()).toBe(originalHTML);
      const restored = doc.root.cloneNode(true) as HTMLElement;
      for (const marker of restored.querySelectorAll('template')) {
        if (isDeletedElement(marker)) marker.remove();
      }
      expect(restored.innerHTML).toBe(originalDOM);
      expect(editor.nav.getFocus()).toBe(originalFocus);
      expect(editor.getCursor()?.getPlace()).toBe(originalCursor);
      expect(doc.root.contains(originalFocus)).toBe(true);
      expect(doc.root.contains(originalCursor)).toBe(true);
      expect(editor.canRedo()).toBe(true);

      // act
      while (editor.canRedo()) editor.redo();

      // assert
      expect(doc.root.innerHTML).toBe(splitDOM);
      expect(editor.nav.getFocus()).toBe(splitFocus);
      expect(editor.getCursor()?.getPlace()).toBe(splitCursor);
      expect(doc.root.contains(splitFocus)).toBe(true);
      expect(doc.root.contains(splitCursor)).toBe(true);
    } finally {
      editor.destroy();
      style.remove();
    }
  });

  it('replays deleting an inserted empty paragraph', () => {
    // arrange
    const doc = makeRoot('<p></p>');
    const editor = createNullEditor(doc);
    editor.start();
    const originalParagraph = editor.nav.getFocus();
    const originalHTML = editor.serialize();

    try {
      // act
      const inserted = editor.focusOps.insertNewBefore({ tagName: 'p' });
      const entered = editor.handleEnter();
      editor.handleDelete();
      const deletedHTML = doc.root.innerHTML;
      const deletedCursor = editor.getCursor()?.getPlace() ?? null;

      // assert
      expect(inserted).toBe(true);
      expect(entered.isOk()).toBe(true);
      expect(editor.serialize()).toBe('<p></p>');
      expect(identifyChildren(doc.root)).toEqual(['[deleted-element]', '[element:p]']);
      expect(editor.nav.getFocus()).toBe(originalParagraph);
      expect(doc.root.contains(deletedCursor)).toBe(true);

      // act
      while (editor.canUndo()) editor.undo();

      // assert
      expect(editor.serialize()).toBe(originalHTML);
      expect(identifyChildren(doc.root)).toEqual(['[deleted-element]', '[element:p]']);
      expect(editor.nav.getFocus()).toBe(originalParagraph);
      expect(doc.root.contains(editor.nav.getFocus())).toBe(true);

      // act
      while (editor.canRedo()) editor.redo();

      // assert
      expect(doc.root.innerHTML).toBe(deletedHTML);
      expect(editor.nav.getFocus()).toBe(originalParagraph);
      expect(doc.root.contains(editor.nav.getFocus())).toBe(true);
      expect(editor.getCursor()?.getPlace()).toBe(deletedCursor);
      expect(doc.root.contains(deletedCursor)).toBe(true);
    } finally {
      editor.destroy();
    }
  });

  it('keeps focus attached when undoing an inserted paragraph while editing it', () => {
    // arrange
    const doc = makeRoot('<p></p>');
    const editor = createNullEditor(doc);
    editor.start();
    const originalParagraph = editor.nav.getFocus();
    const originalHTML = editor.serialize();

    try {
      const inserted = editor.focusOps.insertNewBefore({ tagName: 'p' });
      const insertedParagraph = editor.nav.getFocus();
      editor.enterEditing();

      // act
      editor.undo();

      // assert
      expect(inserted).toBe(true);
      expect(insertedParagraph).not.toBe(originalParagraph);
      expect(editor.nav.getFocus()).toBe(originalParagraph);
      expect(doc.root.contains(editor.nav.getFocus())).toBe(true);
      expect(doc.root.contains(editor.getCursor()?.getPlace() ?? null)).toBe(true);

      // act
      const entered = editor.handleEnter();

      // assert
      expect(entered.isOk()).toBe(true);
      expect(doc.root.contains(editor.nav.getFocus())).toBe(true);
      expect(doc.root.contains(editor.getCursor()?.getPlace() ?? null)).toBe(true);

      // act
      editor.exitEditing();
      while (editor.canUndo()) editor.undo();

      // assert
      expect(editor.nav.getFocus()).toBe(originalParagraph);
      expect(editor.serialize()).toBe(originalHTML);

      // act
      editor.redo();

      // assert
      expect(identifyChildren(doc.root)).toEqual([
        '[deleted-element]',
        '[element:p]',
        '[element:p]'
      ]);
      expect(doc.root.contains(editor.nav.getFocus())).toBe(true);
    } finally {
      editor.destroy();
    }
  });

  it('exits editing cleanly when redo deletes the only paragraph', () => {
    // arrange
    const doc = makeRoot('<p></p>');
    const editor = createNullEditor(doc);
    editor.start();

    try {
      editor.focusOps.delete();
      editor.undo();
      editor.enterEditing();

      // act
      editor.redo();

      // assert
      expect(editor.isEditing()).toBe(false);
      expect(editor.nav.getFocus()).toBe(doc.root);
    } finally {
      editor.destroy();
    }
  });

  it('replays a split followed by deleting an empty paragraph', () => {
    // arrange
    const doc = makeRoot('<p></p><p></p>');
    const editor = createNullEditor(doc);
    editor.start();

    try {
      editor.enterEditing();
      const originalDOM = doc.root.innerHTML;
      const originalFocus = editor.nav.getFocus();
      const originalCursor = editor.getCursor()?.getPlace();

      // act
      const split = editor.handleEnter();
      editor.moveDown();
      const deleted = editor.focusOps.delete();
      const entered = editor.handleEnter();
      const inserted = editor.focusOps.insertNewBefore({ tagName: 'p' });
      const editedDOM = doc.root.innerHTML;
      const editedFocus = editor.nav.getFocus();
      const editedCursor = editor.getCursor()?.getPlace();

      // assert
      expect(split.isOk()).toBe(true);
      expect(deleted).toBe(true);
      expect(entered.isOk()).toBe(true);
      expect(inserted).toBe(false);
      expect(doc.root.contains(editedCursor ?? null)).toBe(true);

      // act
      while (editor.canUndo()) editor.undo();

      // assert
      const restored = doc.root.cloneNode(true) as HTMLElement;
      const markers = [...restored.querySelectorAll('template')].filter(isDeletedElement);
      expect(markers).toHaveLength(3);
      for (const marker of markers) marker.remove();
      expect(restored.innerHTML).toBe(originalDOM);
      expect(editor.nav.getFocus()).toBe(originalFocus);
      expect(editor.getCursor()?.getPlace()).toBe(originalCursor);
      expect(doc.root.contains(originalCursor ?? null)).toBe(true);
      expect(editor.canRedo()).toBe(true);

      // act
      while (editor.canRedo()) editor.redo();

      // assert
      expect(doc.root.innerHTML).toBe(editedDOM);
      expect(editor.nav.getFocus()).toBe(editedFocus);
      expect(editor.getCursor()?.getPlace()).toBe(editedCursor);
      expect(doc.root.contains(editedCursor ?? null)).toBe(true);
    } finally {
      editor.destroy();
    }
  });

  it('split-then-modify', () => {
    // arrange
    const doc = makeRoot(
      p(
        { id: 'p1' },
        t('one'), //
        s(),
        t('two'),
        s(),
        t('three')
      )
    );
    const editor = createNullEditor(doc);
    editor.start();
    editor.enterEditing(findTokenByText(doc.root, 'two'));

    // act
    const cursor = editor.getCursor();
    expect(cursor).toBeDefined();
    cursor?.splitAtToken();
    editor.exitEditing({ focusElement: byId(doc, 'p1') });
    editor.focusOps.insertNewAfter({ tagName: 'ul', children: [{ tagName: 'li' }] });

    // assert
    expect(identifyChildren(doc.root)).toEqual(['[element:p#p1]', '[element:ul]', '[element:p]']);
    expect(identifyChildren(byId(doc, 'p1'))).toEqual(['one', '[nodeType=3:" "]', 'two']);
    expect(identify(doc.root.children[1]?.firstElementChild)).toBe('[element:li]');
    expect(identifyChildren(doc.root.children[2])).toEqual(['[nodeType=3:" "]', 'three']);

    // act
    editor.undo();
    editor.undo();

    // assert
    expect(identifyChildren(doc.root)).toEqual([
      '[element:p#p1]',
      '[deleted-element]',
      '[deleted-element]'
    ]);
    expect(identifyChildren(byId(doc, 'p1'))).toEqual([
      'one',
      '[nodeType=3:" "]',
      'two',
      '[deleted-element]',
      '[nodeType=3:" "]',
      'three'
    ]);

    // act
    editor.redo();
    editor.redo();

    // assert
    expect(identifyChildren(doc.root)).toEqual(['[element:p#p1]', '[element:ul]', '[element:p]']);
    expect(identifyChildren(byId(doc, 'p1'))).toEqual(['one', '[nodeType=3:" "]', 'two']);
    expect(identify(doc.root.children[1]?.firstElementChild)).toBe('[element:li]');
    expect(identifyChildren(doc.root.children[2])).toEqual(['[nodeType=3:" "]', 'three']);

    editor.destroy();
  });
});

function serialize(doc: JsedDocument): string {
  const clone = doc.root.cloneNode(true) as HTMLElement;
  removeArtifacts(clone);
  for (const el of clone.querySelectorAll('[class=""]')) el.removeAttribute('class');
  return clone.innerHTML;
}

describe('replaceWithText multi-word replay', () => {
  it('anchor on a split-off paragraph keeps word order across undo/redo/undo', () => {
    // arrange
    const doc = makeRoot('<p></p>');
    const editor = createNullEditor(doc);
    editor.start();
    editor.handleEnter();
    editor.handleEnter();
    const cursor = editor.getCursor()!;
    const anchor = cursor.getPlace();

    // act
    cursor.replaceWithText('x yy');
    const typedFocus = editor.nav.getFocus();

    // assert
    expect(serialize(doc)).toBe('<p></p><p>x yy</p>');
    expect(cursor.getPlace().textContent).toBe('yy');

    // act
    undoAll(editor);

    // assert
    expect(serialize(doc)).toBe('<p></p>');

    // act
    redoAll(editor);

    // assert
    expect(serialize(doc)).toBe('<p></p><p>x yy</p>');
    expect(editor.getCursor()!.getPlace().textContent).toBe('yy');
    expect(editor.nav.getFocus()).toBe(typedFocus);
    expect(doc.root.contains(anchor)).toBe(true);
    expect(anchor.textContent).toBe('x');

    // act
    undoAll(editor);

    // assert
    expect(serialize(doc)).toBe('<p></p>');
    editor.destroy();
  });

  it('three words on an anchor', () => {
    // arrange
    const doc = makeRoot('<p></p>');
    const editor = createNullEditor(doc);
    editor.start();
    editor.handleEnter();
    editor.handleEnter();
    editor.getCursor()!.replaceWithText('aa bb cc');

    // act
    undoAll(editor);
    redoAll(editor);

    // assert
    expect(serialize(doc)).toBe('<p></p><p>aa bb cc</p>');
    expect(editor.getCursor()!.getPlace().textContent).toBe('cc');
    editor.destroy();
  });

  it('normal token in a split-off paragraph', () => {
    // arrange
    const doc = makeRoot('<p>one</p>');
    const editor = createNullEditor(doc);
    editor.start();
    editor.handleEnter();
    editor.handleEnter();
    editor.getCursor()!.replaceWithText('aa bb');

    // act
    undoAll(editor);
    redoAll(editor);

    // assert
    expect(serialize(doc)).toBe('<p>one</p><p>aa bb</p>');
    undoAll(editor);
    expect(serialize(doc)).toBe('<p>one</p>');
    editor.destroy();
  });

  it('normal token rewritten with three words', () => {
    // arrange
    const doc = makeRoot('<p>one two</p>');
    const editor = createNullEditor(doc);
    editor.start();
    editor.handleEnter();
    const original = editor.getCursor()!.getPlace();
    editor.getCursor()!.replaceWithText('aa bb cc');

    // assert
    expect(serialize(doc)).toBe('<p>aa bb cc two</p>');

    // act
    undoAll(editor);

    // assert
    expect(serialize(doc)).toBe('<p>one two</p>');
    expect(editor.getCursor()?.getPlace()).toBe(original);

    // act
    redoAll(editor);

    // assert
    expect(serialize(doc)).toBe('<p>aa bb cc two</p>');
    expect(editor.getCursor()!.getPlace().textContent).toBe('cc');

    // act
    undoAll(editor);

    // assert
    expect(serialize(doc)).toBe('<p>one two</p>');
    expect(editor.getCursor()?.getPlace()).toBe(original);
    editor.destroy();
  });
});

describe('delete in edit mode then move, replay', () => {
  function expectFocusAttached(doc: JsedDocument, editor: Editor, step: string): void {
    const focus = editor.nav.getFocus();
    expect(focus && doc.root.contains(focus) && focus.isConnected, step).toBe(true);
  }

  function replayAll(doc: JsedDocument, editor: Editor): void {
    for (const direction of ['undo', 'redo', 'undo'] as const) {
      while (direction === 'undo' ? editor.canUndo() : editor.canRedo()) {
        editor[direction]();
        expectFocusAttached(doc, editor, direction);
      }
    }
  }

  for (const move of ['moveDown', 'moveUp'] as const) {
    it(`keeps focus attached: insertBefore, enterEditing, handleDelete, ${move}`, () => {
      // arrange
      const doc = makeRoot('<p></p><p></p>');
      const editor = createNullEditor(doc);
      editor.start();

      try {
        editor.focusOps.insertNewBefore({ tagName: 'p' });
        editor.enterEditing();
        editor.handleDelete();
        editor[move]();
        expectFocusAttached(doc, editor, move);

        // act & assert
        replayAll(doc, editor);
      } finally {
        editor.destroy();
      }
    });
  }
});

describe('selection removing a paragraph, view-mode replay', () => {
  for (const op of ['delete', 'replace'] as const) {
    it(`keeps focus attached: ${op} selection across paragraphs, exit, undo, focus, redo`, () => {
      // arrange
      const doc = makeRoot('<p id="p1">a</p><p id="p2">b</p>');
      const editor = createNullEditor(doc);
      editor.start();

      try {
        editor.enterEditing(findTokenByText(doc.root, 'a'));
        const cursor = editor.getCursor()!;
        cursor.extendNext();
        if (op === 'delete') cursor.delete();
        else cursor.replaceWithText('x');
        editor.exitEditing();
        editor.undo();
        editor.nav.FOCUS(byId(doc, 'p1'));

        // act
        editor.redo();

        // assert
        const focus = editor.nav.getFocus();
        expect(focus && doc.root.contains(focus) && focus.isConnected).toBe(true);
      } finally {
        editor.destroy();
      }
    });
  }
});
