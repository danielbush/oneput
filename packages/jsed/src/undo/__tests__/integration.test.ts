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
import type { JsedDocument } from '../../JsedDocument.js';
import { isAnchor, isDeletedElement } from '../../lib/core/taxonomy.js';

function createNullEditor(doc: JsedDocument): Editor {
  return Editor.createNull({
    document: doc,
    userInput: Controller.createNull().input
  });
}

describe('undo / redo integration', () => {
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
    const originalParagraphHTML = originalParagraph?.outerHTML;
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
      expect(originalParagraph?.outerHTML).toBe(originalParagraphHTML);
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
