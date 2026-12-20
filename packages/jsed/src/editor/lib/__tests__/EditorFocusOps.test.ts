import { describe, expect, it } from 'vitest';
import {
  byId,
  em,
  frag,
  identifyChildren,
  inlineStyleHack,
  makeRoot,
  p,
  strong
} from '../../../test/util.js';
import { Editor } from '../../Editor.js';
import type { JsedDocument } from '../../../JsedDocument.js';
import { Controller } from '@oneput/oneput';

/**
 * `EditorFocusOps` is the orchestration layer over the FOCUS records. The
 * records' own behaviour (forward mutation, FOCUS placement, required-child
 * focus, no-op modes, undo/redo) is covered at the record level in
 * `../ops/__tests__/*.test.ts`. Here we only exercise what the facade adds:
 * recording each record on the shared `UndoRecorder` (so `editor.undo()` works)
 * and its `can*` guards.
 */
function createNullEditor(doc: JsedDocument): Editor {
  return Editor.createNull({
    document: doc,
    userInput: Controller.createNull().input
  });
}

describe('insertNewAfter (orchestration)', () => {
  it('records on the UndoRecorder so undo works through the facade', () => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1' }, 'foo'), p({ id: 'p2' }, 'bar')));
    const editor = createNullEditor(doc);
    editor.start();

    // act
    const inserted = editor.focusOps.insertNewAfter({ tagName: 'p' });

    // assert
    expect(inserted).toBe(true);
    expect(editor.canUndo()).toBe(true);
    editor.undo();
    expect(identifyChildren(doc.root)).toEqual([
      '[element:p#p1]',
      '[deleted-element]',
      '[element:p#p2]'
    ]);

    editor.destroy();
  });

  it('records nothing on a no-op', () => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1' }, 'foo'), p({ id: 'p2' }, 'bar')));
    const editor = createNullEditor(doc);
    editor.start();
    editor.enterEditing(byId(doc, 'p1'));

    // act
    const inserted = editor.focusOps.insertNewAfter({ tagName: 'p' });

    // assert
    expect(inserted).toBe(false);
    expect(editor.canUndo()).toBe(false);

    editor.destroy();
  });
});

describe('insertNewBefore (orchestration)', () => {
  it('records on the UndoRecorder so undo works through the facade', () => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1' }, 'foo'), p({ id: 'p2' }, 'bar')));
    const editor = createNullEditor(doc);
    editor.start();
    editor.nav.REQUEST_FOCUS(byId(doc, 'p2'));

    // act
    const inserted = editor.focusOps.insertNewBefore({ tagName: 'p' });

    // assert
    expect(inserted).toBe(true);
    expect(editor.canUndo()).toBe(true);
    editor.undo();
    expect(identifyChildren(doc.root)).toEqual([
      '[element:p#p1]',
      '[deleted-element]',
      '[element:p#p2]'
    ]);

    editor.destroy();
  });

  it('records nothing on a no-op', () => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1' }, 'foo'), p({ id: 'p2' }, 'bar')));
    const editor = createNullEditor(doc);
    editor.start();
    editor.enterEditing(byId(doc, 'p1'));

    // act
    const inserted = editor.focusOps.insertNewBefore({ tagName: 'p' });

    // assert
    expect(inserted).toBe(false);
    expect(editor.canUndo()).toBe(false);

    editor.destroy();
  });
});

describe('appendNew (orchestration)', () => {
  it('records on the UndoRecorder so undo works through the facade', () => {
    // arrange
    const doc = makeRoot(p({ id: 'p1' }, 'foo'));
    const editor = createNullEditor(doc);
    editor.start();

    // act
    const inserted = editor.focusOps.appendNew({ tagName: 'span' });
    const appended = byId(doc, 'p1').lastElementChild;

    // assert
    expect(inserted).toBe(true);
    expect(editor.canUndo()).toBe(true);
    editor.undo();
    expect(doc.root.contains(appended!)).toBe(false);

    editor.destroy();
  });

  it('canAppend is false and appendNew is a no-op for a tag without child elements', () => {
    // arrange
    const doc = makeRoot('<br id="break">');
    const editor = createNullEditor(doc);
    editor.start();
    editor.nav.FOCUS(byId(doc, 'break'));

    // act + assert
    expect(editor.focusOps.canAppend()).toBe(false);
    expect(editor.focusOps.appendNew({ tagName: 'span' })).toBe(false);
    expect(editor.canUndo()).toBe(false);

    editor.destroy();
  });
});

describe('delete (orchestration)', () => {
  it('records on the UndoRecorder so undo works through the facade', () => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1' }, 'foo'), p({ id: 'p2' }, 'bar')));
    const editor = createNullEditor(doc);
    editor.start();
    const p1 = byId(doc, 'p1');

    // act
    const deleted = editor.focusOps.delete();

    // assert
    expect(deleted).toBe(true);
    expect(editor.canUndo()).toBe(true);
    editor.undo();
    expect(doc.root.contains(p1)).toBe(true);

    editor.destroy();
  });

  it('canDelete is false and delete is a no-op for the document root', () => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1' }, 'foo'), p({ id: 'p2' }, 'bar')));
    const editor = createNullEditor(doc);
    editor.start();
    editor.nav.FOCUS(doc.root);

    // act + assert
    expect(editor.focusOps.canDelete()).toBe(false);
    expect(editor.focusOps.delete()).toBe(false);
    expect(editor.canUndo()).toBe(false);

    editor.destroy();
  });
});

describe('patchElement (orchestration)', () => {
  it('records on the UndoRecorder so undo works through the facade', () => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1' }, 'foo'), p({ id: 'p2' }, 'bar')));
    const editor = createNullEditor(doc);
    editor.start();
    const target = byId(doc, 'p2');

    // act
    const patched = editor.focusOps.patchElement(target, {
      attributes: { 'aria-label': 'Complete' }
    });

    // assert
    expect(patched).toBe(true);
    expect(target.getAttribute('aria-label')).toBe('Complete');
    expect(editor.canUndo()).toBe(true);

    // act
    editor.undo();

    // assert
    expect(target.hasAttribute('aria-label')).toBe(false);

    // act
    editor.redo();

    // assert
    expect(target.getAttribute('aria-label')).toBe('Complete');

    editor.destroy();
  });
});

describe('convert (orchestration)', () => {
  it('records on the UndoRecorder so undo/redo work through the facade', () => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1' }, 'foo'), p({ id: 'p2' }, 'bar')));
    const editor = createNullEditor(doc);
    editor.start();
    const original = byId(doc, 'p2');
    editor.nav.REQUEST_FOCUS(original);

    // act
    const converted = editor.focusOps.convert('h2');

    // assert
    expect(converted).toBe(true);
    expect(original.isConnected).toBe(false);
    expect(editor.nav.getFocus()?.tagName).toBe('H2');

    // act
    editor.undo();

    // assert
    expect(original.isConnected).toBe(true);
    expect(editor.nav.getFocus()).toBe(original);

    // act
    editor.redo();

    // assert
    expect(editor.nav.getFocus()?.tagName).toBe('H2');

    editor.destroy();
  });
});

describe('unwrap (orchestration)', () => {
  it('records on the UndoRecorder so undo/redo work through the facade', () => {
    // arrange
    const doc = makeRoot(
      frag(p({ id: 'p1' }, 'a ', em({ id: 'e', ...inlineStyleHack }, 'b'), ' c'))
    );
    const editor = createNullEditor(doc);
    editor.start();
    const wrapper = byId(doc, 'e');
    editor.nav.REQUEST_FOCUS(wrapper);

    // act
    const unwrapped = editor.focusOps.unwrap();

    // assert
    expect(unwrapped).toBe(true);
    expect(wrapper.isConnected).toBe(false);

    // act
    editor.undo();

    // assert
    expect(wrapper.isConnected).toBe(true);
    expect(editor.nav.getFocus()).toBe(wrapper);

    // act
    editor.redo();

    // assert
    expect(wrapper.isConnected).toBe(false);

    editor.destroy();
  });

  it('records nothing on a no-op', () => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1' }, 'a')));
    const editor = createNullEditor(doc);
    editor.start();
    editor.nav.REQUEST_FOCUS(byId(doc, 'p1'));

    // act
    const unwrapped = editor.focusOps.unwrap();

    // assert
    expect(unwrapped).toBe(false);
    expect(editor.canUndo()).toBe(false);

    editor.destroy();
  });
});

describe('cut/paste in place (orchestration)', () => {
  const setup = () => {
    const doc = makeRoot(frag(p({ id: 'p1' }, 'a'), p({ id: 'p2' }, 'b'), p({ id: 'p3' }, 'c')));
    const editor = createNullEditor(doc);
    editor.start();
    return { doc, editor };
  };

  it('pasteAfter records nothing when cut is already next sibling', () => {
    // arrange
    const { doc, editor } = setup();
    editor.state.nav.FOCUS(byId(doc, 'p2'));
    editor.focusOps.cut();
    editor.state.nav.FOCUS(byId(doc, 'p1'));

    // act
    const pasted = editor.focusOps.pasteAfter();

    // assert
    expect(pasted).toBe(false);
    expect(editor.canUndo()).toBe(false);

    editor.destroy();
  });

  it('pasteBefore records nothing when cut is already previous sibling', () => {
    // arrange
    const { doc, editor } = setup();
    editor.state.nav.FOCUS(byId(doc, 'p1'));
    editor.focusOps.cut();
    editor.state.nav.FOCUS(byId(doc, 'p2'));

    // act
    const pasted = editor.focusOps.pasteBefore();

    // assert
    expect(pasted).toBe(false);
    expect(editor.canUndo()).toBe(false);

    editor.destroy();
  });

  it('pasteAppend records nothing when cut is already last child', () => {
    // arrange
    const { doc, editor } = setup();
    editor.state.nav.FOCUS(byId(doc, 'p3'));
    editor.focusOps.cut();
    editor.state.nav.FOCUS(doc.root);

    // act
    const pasted = editor.focusOps.pasteAppend();

    // assert
    expect(pasted).toBe(false);
    expect(editor.canUndo()).toBe(false);

    editor.destroy();
  });

  it('clears the cut state on a no-op paste', () => {
    // arrange
    const { doc, editor } = setup();
    editor.state.nav.FOCUS(byId(doc, 'p1'));
    editor.focusOps.cut();
    editor.state.nav.FOCUS(byId(doc, 'p2'));
    editor.focusOps.pasteBefore();

    // act
    const pastedAgain = editor.focusOps.pasteAfter();

    // assert
    expect(pastedAgain).toBe(false);
    expect(byId(doc, 'p1').className).not.toContain('marching');

    editor.destroy();
  });

  it('undo after insertBefore, no-op pasteAfter undoes the insert', () => {
    // arrange
    const { doc, editor } = setup();
    editor.state.nav.FOCUS(byId(doc, 'p2'));
    editor.focusOps.cut();
    editor.state.nav.FOCUS(byId(doc, 'p1'));
    editor.focusOps.insertNewBefore({ tagName: 'p' });
    editor.state.nav.FOCUS(byId(doc, 'p1'));

    // act
    editor.focusOps.pasteAfter();
    editor.undo();

    // assert
    expect(identifyChildren(doc.root)).toEqual([
      '[deleted-element]',
      '[element:p#p1]',
      '[element:p#p2]',
      '[element:p#p3]'
    ]);

    editor.destroy();
  });

  it('pasteAfter moves over authored text between elements', () => {
    // arrange
    const doc = makeRoot(
      frag(p({ id: 'p1' }, em({ id: 'em1' }, 'a'), 'hello', strong({ id: 's1' }, 'b')))
    );
    const editor = createNullEditor(doc);
    editor.start();
    editor.state.nav.FOCUS(byId(doc, 's1'));
    editor.focusOps.cut();
    editor.state.nav.FOCUS(byId(doc, 'em1'));

    // act
    const pasted = editor.focusOps.pasteAfter();

    // assert
    expect(pasted).toBe(true);
    expect(editor.canUndo()).toBe(true);
    expect(identifyChildren(byId(doc, 'p1'))).toEqual([
      '[element:em#em1]',
      '[element:strong#s1]',
      '[implicit-line]',
      '[deleted-element]'
    ]);

    editor.destroy();
  });

  it('copy still pastes in place', () => {
    // arrange
    const { doc, editor } = setup();
    editor.state.nav.FOCUS(byId(doc, 'p2'));
    editor.focusOps.copy();
    editor.state.nav.FOCUS(byId(doc, 'p1'));

    // act
    const pasted = editor.focusOps.pasteAfter();

    // assert
    expect(pasted).toBe(true);
    expect(editor.canUndo()).toBe(true);

    editor.destroy();
  });
});

describe('cut/paste detached source (orchestration)', () => {
  it('pasteBefore returns false and leaves DOM and history unchanged after convert detaches cut element', () => {
    // arrange
    const doc = makeRoot('<blockquote id="bq"><p id="p1"></p></blockquote>');
    const editor = createNullEditor(doc);
    editor.start();
    const cutTarget = byId(doc, 'p1');
    editor.state.nav.FOCUS(cutTarget);
    editor.focusOps.cut();
    editor.focusOps.convert('h2');
    const htmlBeforePaste = doc.root.innerHTML;
    const recordsBeforePaste = editor.state.history.getRecords().length;

    // act
    const pasted = editor.focusOps.pasteBefore();

    // assert
    expect(pasted).toBe(false);
    expect(doc.root.innerHTML).toBe(htmlBeforePaste);
    expect(cutTarget.isConnected).toBe(false);
    expect(editor.state.history.getRecords()).toHaveLength(recordsBeforePaste);

    editor.destroy();
  });
});
