import { describe, expect, it, test } from 'vitest';
import {
  byId,
  div,
  em,
  findTokenByText,
  frag,
  hr,
  identifyChildren,
  img,
  inlineStyleHack,
  makeRoot,
  p,
  strong,
  table,
  tbody,
  td,
  tr
} from '../../../test/util.js';
import { Editor } from '../../Editor.js';
import type { JsedDocument } from '../../../JsedDocument.js';
import { JSED_MARCHING_ANTS_CLASS } from '../../../lib/core/taxonomy.js';
import { getAllowableInsertAfterTags } from '../../../lib/core/dom-rules.js';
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

  test('read-only: canDelete is false and delete is a no-op', () => {
    // arrange
    const doc = makeRoot(p({ id: 'p1' }, 'a'));
    const editor = createNullEditor(doc);
    editor.start();
    const p1 = byId(doc, 'p1');
    editor.nav.FOCUS(p1);
    editor.setReadOnly(true);

    // act + assert
    expect(editor.focusOps.canDelete()).toBe(false);
    expect(editor.focusOps.delete()).toBe(false);
    expect(doc.root.contains(p1)).toBe(true);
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

describe('after a delete leaves a DELETE_MARKER', () => {
  it('still inserts a tbody after the remaining one', () => {
    // arrange
    const doc = makeRoot(
      '<table id="t"><tbody id="b1"><tr><td>a</td></tr></tbody><tbody id="b2"><tr><td>b</td></tr></tbody></table>'
    );
    const editor = createNullEditor(doc);
    editor.start();
    editor.nav.FOCUS(byId(doc, 'b2'));
    editor.focusOps.delete();
    editor.nav.FOCUS(byId(doc, 'b1'));
    const option = editor.focusOps.getInsertAfterOptions().find((o) => o.id === 'tbody')!;

    // act
    const tags = getAllowableInsertAfterTags(byId(doc, 'b1'));
    const inserted = editor.focusOps.insertNewAfter(option.spec);

    // assert
    expect(tags).toEqual(['tbody', 'tfoot']);
    expect(inserted).toBe(true);

    editor.destroy();
  });

  it('refuses an unchanged patch without recording it', () => {
    // arrange
    const doc = makeRoot('<div id="d">foo <em id="e" style="display:inline;">x</em> bar</div>');
    const editor = createNullEditor(doc);
    editor.start();
    editor.nav.FOCUS(byId(doc, 'e'));
    editor.focusOps.delete();
    const children = document.createDocumentFragment();
    children.append('foo  bar');

    // act
    const patched = editor.focusOps.patchElement(byId(doc, 'd'), { children });
    editor.undo();

    // assert
    expect(patched).toBe(false);
    expect(identifyChildren(byId(doc, 'd'))).toContain('[element:em#e]');
    expect(editor.canUndo()).toBe(false);

    editor.destroy();
  });

  it('undoes and redoes a changed patch across the delete', () => {
    // arrange
    const doc = makeRoot('<div id="d"><p id="p1">a</p><p id="p2">b</p></div>');
    const editor = createNullEditor(doc);
    editor.start();
    const target = byId(doc, 'd');
    editor.nav.FOCUS(byId(doc, 'p2'));
    editor.focusOps.delete();
    const children = document.createDocumentFragment();
    children.append(document.createElement('hr'));

    // act
    editor.focusOps.patchElement(target, { children });
    editor.undo();
    editor.undo();

    // assert
    expect(identifyChildren(target)).toEqual(['[element:p#p1]', '[element:p#p2]']);

    // act
    editor.redo();
    editor.redo();

    // assert
    expect(identifyChildren(target)).toContain('[element:hr]');

    // act
    editor.undo();
    editor.undo();

    // assert
    expect(identifyChildren(target)).toEqual(['[element:p#p1]', '[element:p#p2]']);

    editor.destroy();
  });
});

describe('convert (orchestration)', () => {
  test.each([
    ['focusable', true],
    ['root', false],
    ['editing', false],
    ['read-only', false]
  ])('canConvert: %s', (name, expected) => {
    // arrange
    const doc = makeRoot(p({ id: 'p1' }, 'foo'));
    const editor = createNullEditor(doc);
    editor.start();
    editor.nav.FOCUS(name === 'root' ? doc.root : byId(doc, 'p1'));
    if (name === 'editing') editor.enterEditing();
    if (name === 'read-only') editor.setReadOnly(true);

    // act
    const result = editor.focusOps.canConvert();

    // assert
    expect(result).toBe(expected);
    editor.destroy();
  });

  test.each(['root', 'no focus', 'detached'])('getConversionCandidates: %s', (name) => {
    // arrange
    const doc = makeRoot(p({ id: 'p1' }, 'foo'));
    const editor = createNullEditor(doc);
    editor.start();
    const target = byId(doc, 'p1');
    editor.nav.FOCUS(name === 'root' ? doc.root : target);
    if (name === 'no focus') editor.nav.clearFocus();
    if (name === 'detached') target.remove();

    // act
    const result = editor.focusOps.getConversionCandidates();

    // assert
    expect(result).toEqual([]);
    editor.destroy();
  });

  test('refused tag returns false and records nothing', () => {
    // arrange
    const doc = makeRoot(p({ id: 'p1' }, 'foo'));
    const editor = createNullEditor(doc);
    editor.start();
    editor.nav.FOCUS(byId(doc, 'p1'));
    const before = doc.root.innerHTML;

    // act
    const converted = editor.focusOps.convert('script');

    // assert
    expect(converted).toBe(false);
    expect(doc.root.innerHTML).toBe(before);
    expect(editor.canUndo()).toBe(false);
    editor.destroy();
  });

  test.each([
    ['td -> div', 'div', false, false],
    ['td -> th', 'th', false, true],
    ['read-only', 'th', true, false]
  ])('convert: %s', (_name, tagName, readOnly, expected) => {
    // arrange
    const doc = makeRoot(table(tbody(tr(td({ id: 'c' }, 'one')))));
    const editor = createNullEditor(doc);
    editor.start();
    const cell = byId(doc, 'c');
    editor.nav.FOCUS(cell);
    editor.setReadOnly(readOnly);

    // act
    const converted = editor.focusOps.convert(tagName);

    // assert
    expect(converted).toBe(expected);
    expect(cell.isConnected).toBe(!expected);
    expect(byId(doc, 'c').localName).toBe(expected ? tagName : 'td');
    expect(editor.canUndo()).toBe(expected);
    editor.destroy();
  });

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
  test.each(['img', 'br'])('void %s: canUnwrap false, unwrap no-op', (tag) => {
    // arrange
    const doc = makeRoot(`<p id="p1">a <${tag} id="v" style="${inlineStyleHack.style}"> c</p>`);
    const el = byId(doc, 'v');
    const editor = createNullEditor(doc);
    editor.start();
    editor.nav.FOCUS(el);

    // act
    const can = editor.focusOps.canUnwrap();
    const unwrapped = editor.focusOps.unwrap();

    // assert
    expect(can).toBe(false);
    expect(unwrapped).toBe(false);
    expect(el.isConnected).toBe(true);
    expect(editor.canUndo()).toBe(false);
    editor.destroy();
  });

  test('read-only: canUnwrap is false and unwrap is a no-op', () => {
    // arrange
    const doc = makeRoot(p({ id: 'p1' }, em({ id: 'e', ...inlineStyleHack }, 'b')));
    const editor = createNullEditor(doc);
    editor.start();
    const el = byId(doc, 'e');
    editor.nav.FOCUS(el);
    editor.setReadOnly(true);

    // act + assert
    expect(editor.focusOps.canUnwrap()).toBe(false);
    expect(editor.focusOps.unwrap()).toBe(false);
    expect(doc.root.contains(el)).toBe(true);
    expect(editor.canUndo()).toBe(false);
    editor.destroy();
  });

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

  it('keeps the cut state on a no-op paste', () => {
    // arrange
    const { doc, editor } = setup();
    editor.state.nav.FOCUS(byId(doc, 'p1'));
    editor.focusOps.cut();
    editor.state.nav.FOCUS(byId(doc, 'p2'));
    editor.focusOps.pasteBefore();

    // act
    const canPaste = editor.focusOps.canPaste();

    // assert
    expect(canPaste).toBe(true);
    expect(byId(doc, 'p1').className).toContain('marching');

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

  it.each([
    { paste: 'pasteAfter', cut: 's1', target: 'em1' },
    { paste: 'pasteBefore', cut: 'em1', target: 's1' },
    { paste: 'pasteAppend', cut: 's1', target: 'p1' }
  ] as const)('$paste across an ANCHOR into the same place records nothing', (move) => {
    // arrange
    const html = p(
      { id: 'p1' },
      em({ id: 'em1', ...inlineStyleHack }, 'a'),
      strong({ id: 's1', ...inlineStyleHack }, 'b')
    );
    const doc = makeRoot(html, { anchorize: true });
    const editor = createNullEditor(doc);
    editor.start();
    editor.state.nav.FOCUS(byId(doc, move.cut));
    editor.focusOps.cut();
    editor.state.nav.FOCUS(byId(doc, move.target));

    // act
    const pasted = editor.focusOps[move.paste]();

    // assert
    expect(pasted).toBe(false);
    expect(editor.canUndo()).toBe(false);
    expect(identifyChildren(byId(doc, 'p1'))).toEqual([
      '[anchor]',
      '[element:em#em1]',
      '[anchor]',
      '[element:strong#s1]',
      '[anchor]'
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

describe('paste within a void element (orchestration)', () => {
  test.each([
    { op: 'cut', target: 'hr1' },
    { op: 'copy', target: 'hr1' },
    { op: 'cut', target: 'img1' },
    { op: 'copy', target: 'img1' }
  ] as const)('$op, pasteAppend into $target refused', ({ op, target }) => {
    // arrange
    const doc = makeRoot(
      frag(p({ id: 'p1' }, 'foo'), hr({ id: 'hr1' }), img({ id: 'img1', src: 'a.png' }))
    );
    const editor = createNullEditor(doc);
    editor.start();
    editor.nav.FOCUS(byId(doc, 'p1'));
    editor.focusOps[op]();
    editor.nav.FOCUS(byId(doc, target));
    const before = editor.serialize();

    // act
    const pasted = editor.focusOps.pasteAppend();

    // assert
    expect(pasted).toBe(false);
    expect(identifyChildren(doc.root)).toEqual([
      '[element:p#p1]',
      '[element:hr#hr1]',
      '[element:img#img1]'
    ]);
    expect(byId(doc, target).childNodes).toHaveLength(0);
    expect(editor.serialize()).toBe(before);
    expect(byId(doc, 'p1').classList.contains(JSED_MARCHING_ANTS_CLASS)).toBe(true);
    expect(editor.canUndo()).toBe(false);

    editor.destroy();
  });
});

describe('cut/paste detached source (orchestration)', () => {
  it('pasteBefore returns false and leaves DOM and history unchanged after convert detaches cut element', () => {
    // arrange
    const doc = makeRoot('<div id="d"><p id="p1"></p></div>');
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

describe('cancel cut/copy on mutation (orchestration)', () => {
  it('cancels cut on convert and does not restore marching ants on undo', () => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1' }, 'foo'), p({ id: 'p2' }, 'bar')));
    const editor = createNullEditor(doc);
    editor.start();
    const original = byId(doc, 'p1');
    editor.state.nav.FOCUS(original);
    editor.focusOps.cut();
    expect(original.classList.contains(JSED_MARCHING_ANTS_CLASS)).toBe(true);

    // act
    editor.focusOps.convert('h2');

    // assert
    expect(original.classList.contains(JSED_MARCHING_ANTS_CLASS)).toBe(false);
    expect(original.hasAttribute('class')).toBe(false);
    editor.state.nav.FOCUS(byId(doc, 'p2'));
    expect(editor.focusOps.pasteAfter()).toBe(false);

    // act
    editor.undo();

    // assert
    expect(original.isConnected).toBe(true);
    expect(original.classList.contains(JSED_MARCHING_ANTS_CLASS)).toBe(false);

    editor.destroy();
  });

  it('cancels cut on delete and does not restore marching ants on undo', () => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1' }, 'foo'), p({ id: 'p2' }, 'bar')));
    const editor = createNullEditor(doc);
    editor.start();
    const target = byId(doc, 'p1');
    editor.state.nav.FOCUS(target);
    editor.focusOps.cut();

    // act
    editor.focusOps.delete();

    // assert
    expect(target.classList.contains(JSED_MARCHING_ANTS_CLASS)).toBe(false);
    expect(editor.focusOps.pasteAfter()).toBe(false);

    // act
    editor.undo();

    // assert
    expect(target.isConnected).toBe(true);
    expect(target.classList.contains(JSED_MARCHING_ANTS_CLASS)).toBe(false);

    editor.destroy();
  });

  it('cancels cut on unwrap and removes marching ants', () => {
    // arrange
    const doc = makeRoot(
      frag(p({ id: 'p1' }, 'a ', em({ id: 'e', ...inlineStyleHack }, 'b'), ' c'))
    );
    const editor = createNullEditor(doc);
    editor.start();
    const wrapper = byId(doc, 'e');
    editor.state.nav.FOCUS(wrapper);
    editor.focusOps.cut();

    // act
    editor.focusOps.unwrap();

    // assert
    expect(wrapper.classList.contains(JSED_MARCHING_ANTS_CLASS)).toBe(false);
    expect(wrapper.hasAttribute('class')).toBe(false);
    expect(editor.focusOps.pasteAfter()).toBe(false);

    // act
    editor.undo();

    // assert
    expect(wrapper.isConnected).toBe(true);
    expect(wrapper.classList.contains(JSED_MARCHING_ANTS_CLASS)).toBe(false);

    editor.destroy();
  });

  it('cancels cut when a descendant inside the cut element is deleted', () => {
    // arrange
    const doc = makeRoot(
      frag(
        p({ id: 'p1' }, 'a ', em({ id: 'e', ...inlineStyleHack }, 'b'), ' c'),
        p({ id: 'p2' }, 'd')
      )
    );
    const editor = createNullEditor(doc);
    editor.start();
    const parent = byId(doc, 'p1');
    editor.state.nav.FOCUS(parent);
    editor.focusOps.cut();
    editor.state.nav.FOCUS(byId(doc, 'e'));

    // act
    editor.focusOps.delete();

    // assert
    expect(parent.classList.contains(JSED_MARCHING_ANTS_CLASS)).toBe(false);
    editor.state.nav.FOCUS(byId(doc, 'p2'));
    expect(editor.focusOps.pasteAfter()).toBe(false);

    editor.destroy();
  });

  it('cancels cut when text inside the cut element is edited', async () => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1' }, 'foo'), p({ id: 'p2' }, 'bar')));
    const userInput = Controller.createNull().input;
    const editor = Editor.createNull({ document: doc, userInput });
    editor.start();
    const cutTarget = byId(doc, 'p1');
    editor.state.nav.FOCUS(cutTarget);
    editor.focusOps.cut();
    editor.enterEditing(cutTarget);

    // act
    await userInput.typeText('edited');

    // assert
    expect(cutTarget.classList.contains(JSED_MARCHING_ANTS_CLASS)).toBe(false);
    editor.exitEditing();
    editor.state.nav.FOCUS(byId(doc, 'p2'));
    expect(editor.focusOps.pasteAfter()).toBe(false);

    editor.destroy();
  });

  it('keeps cut active when an unrelated sibling element is edited', async () => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1' }, 'foo'), p({ id: 'p2' }, 'bar')));
    const userInput = Controller.createNull().input;
    const editor = Editor.createNull({ document: doc, userInput });
    editor.start();
    const cutTarget = byId(doc, 'p1');
    const sibling = byId(doc, 'p2');
    editor.state.nav.FOCUS(cutTarget);
    editor.focusOps.cut();
    editor.enterEditing(sibling);

    // act
    await userInput.typeText('edited');
    editor.exitEditing();
    editor.state.nav.FOCUS(sibling);
    const pasted = editor.focusOps.pasteAfter();

    // assert
    expect(pasted).toBe(true);
    expect(cutTarget.classList.contains(JSED_MARCHING_ANTS_CLASS)).toBe(false);
    expect(identifyChildren(doc.root)).toEqual([
      '[deleted-element]',
      '[element:p#p2]',
      '[element:p#p1]'
    ]);

    editor.destroy();
  });

  it('clears marching ants from the previous element when cutting or copying another', () => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1', class: 'authored' }, 'foo'), p({ id: 'p2' }, 'bar')));
    const editor = createNullEditor(doc);
    editor.start();
    const p1 = byId(doc, 'p1');
    const p2 = byId(doc, 'p2');
    editor.state.nav.FOCUS(p1);
    editor.focusOps.cut();

    // act
    editor.state.nav.FOCUS(p2);
    editor.focusOps.copy();

    // assert
    expect(p1.classList.contains(JSED_MARCHING_ANTS_CLASS)).toBe(false);
    expect(p1.classList.contains('authored')).toBe(true);
    expect(p2.classList.contains(JSED_MARCHING_ANTS_CLASS)).toBe(true);

    editor.destroy();
  });

  it('cancels cut when splitting a cut paragraph and strips marching ants from both halves', () => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1' }, 'hello world'), p({ id: 'p2' }, 'bar')));
    const editor = createNullEditor(doc);
    editor.start();
    const cutTarget = byId(doc, 'p1');
    editor.state.nav.FOCUS(cutTarget);
    editor.focusOps.cut();
    editor.enterEditing(cutTarget);
    editor.moveNext();

    // act
    editor.handleEnter();

    // assert
    const splitPeer = cutTarget.nextElementSibling as HTMLElement;
    expect(splitPeer).not.toBeNull();
    expect(cutTarget.classList.contains(JSED_MARCHING_ANTS_CLASS)).toBe(false);
    expect(splitPeer.classList.contains(JSED_MARCHING_ANTS_CLASS)).toBe(false);
    editor.exitEditing();
    editor.state.nav.FOCUS(byId(doc, 'p2'));
    expect(editor.focusOps.pasteAfter()).toBe(false);

    editor.destroy();
  });

  it('cancels cut when undo runs while cut is active', () => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1' }, 'foo'), p({ id: 'p2' }, 'bar')));
    const editor = createNullEditor(doc);
    editor.start();
    const cutTarget = byId(doc, 'p1');
    editor.state.nav.FOCUS(byId(doc, 'p2'));
    editor.focusOps.insertNewAfter({ tagName: 'p' });
    editor.state.nav.FOCUS(cutTarget);
    editor.focusOps.cut();

    // act
    editor.undo();

    // assert
    expect(cutTarget.classList.contains(JSED_MARCHING_ANTS_CLASS)).toBe(false);
    editor.state.nav.FOCUS(byId(doc, 'p2'));
    expect(editor.focusOps.pasteAfter()).toBe(false);

    editor.destroy();
  });

  it('cancels copy when text inside the copied element is edited', async () => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1' }, 'foo'), p({ id: 'p2' }, 'bar')));
    const userInput = Controller.createNull().input;
    const editor = Editor.createNull({ document: doc, userInput });
    editor.start();
    const copied = byId(doc, 'p1');
    editor.state.nav.FOCUS(copied);
    editor.focusOps.copy();
    editor.enterEditing(copied);

    // act
    await userInput.typeText('edited');

    // assert
    expect(copied.classList.contains(JSED_MARCHING_ANTS_CLASS)).toBe(false);
    editor.exitEditing();
    editor.state.nav.FOCUS(byId(doc, 'p2'));
    expect(editor.focusOps.pasteAfter()).toBe(false);

    editor.destroy();
  });

  it('keeps cut active when an ancestor receives an attribute-only patch', () => {
    // arrange
    const doc = makeRoot('<blockquote id="bq"><p id="p1">foo</p><p id="p2">bar</p></blockquote>');
    const editor = createNullEditor(doc);
    editor.start();
    const cutTarget = byId(doc, 'p1');
    editor.state.nav.FOCUS(cutTarget);
    editor.focusOps.cut();

    // act
    editor.focusOps.patchElement(byId(doc, 'bq'), { attributes: { 'aria-label': 'Quote' } });
    editor.state.nav.FOCUS(byId(doc, 'p2'));
    const pasted = editor.focusOps.pasteAfter();

    // assert
    expect(pasted).toBe(true);
    expect(cutTarget.classList.contains(JSED_MARCHING_ANTS_CLASS)).toBe(false);
    expect(identifyChildren(byId(doc, 'bq'))).toEqual([
      '[deleted-element]',
      '[element:p#p2]',
      '[element:p#p1]'
    ]);

    editor.destroy();
  });
});

describe('unique attributes (orchestration)', () => {
  const uniqueAttributes = ['data-idable'];
  const values = (el: Element) => [el.getAttribute('id'), el.getAttribute('data-idable')];

  function start(html: string) {
    const doc = makeRoot(html);
    const editor = Editor.createNull({
      document: doc,
      userInput: Controller.createNull().input,
      uniqueAttributes
    });
    editor.start();
    return { doc, editor };
  }

  it('keeps them across convert, undo and redo', () => {
    // arrange
    const { doc, editor } = start('<p id="p1" data-idable="u1">foo</p>');
    const original = byId(doc, 'p1');
    editor.nav.FOCUS(original);
    editor.focusOps.copy();

    // act
    editor.focusOps.convert('h2');
    const converted = byId(doc, 'p1');

    // assert
    expect(converted.tagName).toBe('H2');
    expect(values(converted)).toEqual(['p1', 'u1']);
    expect(converted.classList.contains(JSED_MARCHING_ANTS_CLASS)).toBe(false);

    // act
    editor.undo();

    // assert
    expect(byId(doc, 'p1')).toBe(original);
    expect(values(original)).toEqual(['p1', 'u1']);
    expect(original.classList.contains(JSED_MARCHING_ANTS_CLASS)).toBe(false);

    // act
    editor.redo();

    // assert
    expect(byId(doc, 'p1')).toBe(converted);
    expect(values(converted)).toEqual(['p1', 'u1']);

    editor.destroy();
  });

  it('strips them from a pasted copy and its descendants', () => {
    // arrange
    const { doc, editor } = start(
      '<div id="d" data-idable="u1"><p id="p1" data-idable="u2">foo</p></div>'
    );
    const source = byId(doc, 'd');
    editor.nav.REQUEST_FOCUS(source);
    editor.focusOps.copy();
    const all = (el: Element) => [el, el.querySelector('p')!].map(values);

    // act
    editor.focusOps.pasteAfter();
    const copy = source.nextElementSibling!;

    // assert
    expect(all(copy)).toEqual([
      [null, null],
      [null, null]
    ]);
    expect(all(source)).toEqual([
      ['d', 'u1'],
      ['p1', 'u2']
    ]);

    // act
    editor.undo();

    // assert
    expect(copy.isConnected).toBe(false);
    expect(all(source)).toEqual([
      ['d', 'u1'],
      ['p1', 'u2']
    ]);

    // act
    editor.redo();

    // assert
    expect(copy.isConnected).toBe(true);
    expect(all(copy)).toEqual([
      [null, null],
      [null, null]
    ]);

    editor.destroy();
  });

  it.each([
    { title: 'start-of-line', token: 'hello', first: [null, null], second: ['p1', 'u1'] },
    { title: 'mid-line', token: 'world', first: ['p1', 'u1'], second: [null, null] }
  ])('places them on the content line after a $title split', ({ token, first, second }) => {
    // arrange
    const { doc, editor } = start('<p id="p1" data-idable="u1">hello world</p>');
    const line = byId(doc, 'p1');
    editor.enterEditing(line);
    editor.getCursor()!.place(findTokenByText(line, token));
    editor.getCursor()!.setInsertState('CURSOR_INSERT_BEFORE');

    // act
    editor.handleEnter();
    const peer = line.nextElementSibling!;

    // assert
    expect([line, peer].map(values)).toEqual([first, second]);

    // act
    editor.undo();

    // assert
    expect(peer.isConnected).toBe(false);
    expect(values(line)).toEqual(['p1', 'u1']);

    // act
    editor.redo();

    // assert
    expect([line, peer].map(values)).toEqual([first, second]);

    editor.destroy();
  });
});

describe('copyEmpty (orchestration)', () => {
  it.each([
    { method: 'copyEmptyNext', order: ['[element:p#p1]', '[element:p]'] },
    { method: 'copyEmptyPrevious', order: ['[element:p]', '[element:p#p1]'] }
  ] as const)('$method records and announces undo and redo', ({ method, order }) => {
    // arrange
    const doc = makeRoot(p({ id: 'p1' }, 'foo'));
    const editor = createNullEditor(doc);
    editor.start();
    let documentChanges = 0;
    const elementChanges: string[] = [];
    editor.state.eventsEmitter.subscribe({
      onDocumentChange: () => documentChanges++,
      onElementChange: (event) => elementChanges.push(event.type)
    });

    // act
    const copied = editor.focusOps[method]();

    // assert
    expect(copied).toBe(true);
    expect(identifyChildren(doc.root)).toEqual(order);
    expect(elementChanges).toEqual(['focusable-inserted']);
    expect(documentChanges).toBe(1);

    // act
    editor.undo();

    // assert
    expect(identifyChildren(doc.root)).toContain('[deleted-element]');
    expect(editor.nav.getFocus()).toBe(byId(doc, 'p1'));
    expect(elementChanges).toEqual(['focusable-inserted', 'history-applied']);
    expect(documentChanges).toBe(2);

    // act
    editor.redo();

    // assert
    expect(identifyChildren(doc.root)).toEqual(order);
    expect(elementChanges).toEqual(['focusable-inserted', 'history-applied', 'history-applied']);
    expect(documentChanges).toBe(3);
    editor.destroy();
  });

  test.each(['root', 'editing', 'read-only', 'inline'])('refused: %s', (name) => {
    // arrange
    const doc = makeRoot(p({ id: 'p1' }, em({ id: 'e1', ...inlineStyleHack }, 'foo')));
    const editor = createNullEditor(doc);
    editor.start();
    editor.nav.FOCUS(
      name === 'root' ? doc.root : name === 'inline' ? byId(doc, 'e1') : byId(doc, 'p1')
    );
    if (name === 'editing') editor.enterEditing();
    if (name === 'read-only') editor.setReadOnly(true);
    let documentChanges = 0;
    editor.state.eventsEmitter.subscribe({ onDocumentChange: () => documentChanges++ });

    // act
    const can = editor.focusOps.canCopyEmpty();
    const next = editor.focusOps.copyEmptyNext();
    const previous = editor.focusOps.copyEmptyPrevious();

    // assert
    expect([can, next, previous]).toEqual([false, false, false]);
    expect(identifyChildren(doc.root)).toEqual(['[element:p#p1]']);
    expect(documentChanges).toBe(0);
    expect(editor.canUndo()).toBe(false);
    editor.destroy();
  });
});

describe('clipboard guards', () => {
  const setup = () => {
    const doc = makeRoot(frag(p({ id: 'p1' }, 'a'), p({ id: 'p2' }, 'b')));
    const editor = createNullEditor(doc);
    editor.start();
    editor.nav.FOCUS(byId(doc, 'p1'));
    return { doc, editor };
  };
  type TestEditor = ReturnType<typeof setup>['editor'];
  const block = {
    editing: (editor: TestEditor) => editor.enterEditing(),
    'read-only': (editor: TestEditor) => editor.setReadOnly(true)
  };

  describe.each(['editing', 'read-only'] as const)('%s', (mode) => {
    test.each([
      ['canCut', 'cut'],
      ['canCopy', 'copy']
    ] as const)('%s, %s refused', (can, op) => {
      // arrange
      const { doc, editor } = setup();
      block[mode](editor);

      // act
      const allowed = editor.focusOps[can]();
      const done = editor.focusOps[op]();

      // assert
      expect(allowed).toBe(false);
      expect(done).toBe(false);
      expect(byId(doc, 'p1').classList.contains(JSED_MARCHING_ANTS_CLASS)).toBe(false);
      editor.destroy();
    });

    test.each(['pasteBefore', 'pasteAfter', 'pasteAppend'] as const)(
      '%s refused, clipboard kept',
      (paste) => {
        // arrange
        const { doc, editor } = setup();
        editor.focusOps.copy();
        editor.nav.FOCUS(byId(doc, 'p2'));
        block[mode](editor);
        const before = doc.root.innerHTML;

        // act
        const pasted = editor.focusOps[paste]();

        // assert
        expect(pasted).toBe(false);
        expect(doc.root.innerHTML).toBe(before);
        expect(byId(doc, 'p1').classList.contains(JSED_MARCHING_ANTS_CLASS)).toBe(true);
        editor.destroy();
      }
    );

    test('canPaste false', () => {
      // arrange
      const { editor } = setup();
      editor.focusOps.copy();

      // act
      block[mode](editor);

      // assert
      expect(editor.focusOps.canPaste()).toBe(false);
      editor.destroy();
    });
  });

  test.each(['cut', 'copy'] as const)('%s refused on root', (op) => {
    // arrange
    const { doc, editor } = setup();
    editor.nav.FOCUS(doc.root);

    // act
    const done = editor.focusOps[op]();

    // assert
    expect(editor.focusOps.canCut()).toBe(false);
    expect(editor.focusOps.canCopy()).toBe(false);
    expect(done).toBe(false);
    editor.destroy();
  });
});

describe('clipboard lifecycle', () => {
  const setup = () => {
    const doc = makeRoot(frag(p({ id: 'p1' }, 'a'), p({ id: 'p2' }, 'b')));
    const editor = createNullEditor(doc);
    editor.start();
    editor.nav.FOCUS(byId(doc, 'p1'));
    const changes: boolean[] = [];
    editor.state.eventsEmitter.subscribe({
      onClipboardChange: (hasClipboard) => changes.push(hasClipboard)
    });
    return { doc, editor, changes };
  };
  type Setup = ReturnType<typeof setup>;

  test('empty', () => {
    // arrange
    const { editor, changes } = setup();

    // act
    const cancelled = editor.focusOps.cancelPaste();

    // assert
    expect(cancelled).toBe(false);
    expect(editor.focusOps.canPaste()).toBe(false);
    expect(changes).toEqual([]);
    editor.destroy();
  });

  test.each(['cut', 'copy'] as const)('%s fills', (op) => {
    // arrange
    const { editor, changes } = setup();

    // act
    editor.focusOps[op]();

    // assert
    expect(editor.focusOps.canPaste()).toBe(true);
    expect(changes).toEqual([true]);
    editor.destroy();
  });

  test.each([
    ['paste', ({ editor }: Setup) => editor.focusOps.pasteAfter()],
    ['cancelPaste', ({ editor }: Setup) => editor.focusOps.cancelPaste()],
    ['mutation', ({ editor }: Setup) => editor.focusOps.delete()]
  ])('%s empties once', (_name, empty) => {
    // arrange
    const context = setup();
    const { doc, editor, changes } = context;
    editor.focusOps.cut();
    if (_name === 'paste') editor.nav.FOCUS(byId(doc, 'p2'));

    // act
    const result = empty(context);
    editor.focusOps.clearClipboard();

    // assert
    expect(result).toBe(true);
    expect(editor.focusOps.canPaste()).toBe(false);
    expect(changes).toEqual([true, false]);
    editor.destroy();
  });

  test('second copy', () => {
    // arrange
    const { doc, editor, changes } = setup();
    editor.focusOps.copy();
    editor.nav.FOCUS(byId(doc, 'p2'));

    // act
    editor.focusOps.copy();

    // assert
    expect(changes).toEqual([true, false, true]);
    editor.destroy();
  });

  test('detached copied element: canPaste false and paste refused', () => {
    // arrange
    const { doc, editor } = setup();
    const p1 = byId(doc, 'p1');
    const p2 = byId(doc, 'p2');
    editor.focusOps.copy();
    p1.remove();
    editor.nav.FOCUS(p2);

    // act + assert
    expect(editor.focusOps.canPaste()).toBe(false);
    expect(editor.focusOps.pasteAfter()).toBe(false);
    expect(doc.root.querySelectorAll('p')).toHaveLength(1);
    editor.destroy();
  });

  test('reentrant listener starting cut during copy-paste keeps copy mode', () => {
    // arrange
    const { doc, editor } = setup();
    const p1 = byId(doc, 'p1');
    const p2 = byId(doc, 'p2');
    editor.focusOps.copy();
    editor.nav.FOCUS(p2);
    let triggered = false;
    editor.eventsEmitter.subscribe({
      onClipboardChange: (hasClipboard) => {
        if (!hasClipboard && !triggered) {
          triggered = true;
          editor.focusOps.cut();
        }
      }
    });

    // act
    const pasted = editor.focusOps.pasteAfter();

    // assert
    expect(pasted).toBe(true);
    expect(doc.root.contains(p1)).toBe(true);
    expect(doc.root.querySelectorAll('p')).toHaveLength(3);
    editor.destroy();
  });

  test.each(['pasteBefore', 'pasteAfter', 'pasteAppend'] as const)(
    '%s onto the cut element: clipboard kept',
    (paste) => {
      // arrange
      const doc = makeRoot(frag(p({ id: 'p1' }, 'a'), p({ id: 'p2' }, 'b'), p({ id: 'p3' }, 'c')));
      const editor = createNullEditor(doc);
      editor.start();
      editor.nav.FOCUS(byId(doc, 'p1'));
      const changes: boolean[] = [];
      editor.eventsEmitter.subscribe({ onClipboardChange: (has) => changes.push(has) });
      const p1 = byId(doc, 'p1');
      editor.focusOps.cut();

      // act
      const pasted = editor.focusOps[paste]();

      // assert
      expect(pasted).toBe(false);
      expect(editor.focusOps.canPaste()).toBe(true);
      expect(p1.classList.contains(JSED_MARCHING_ANTS_CLASS)).toBe(true);
      expect(changes).toEqual([true]);
      expect(editor.canUndo()).toBe(false);

      // act
      editor.nav.FOCUS(byId(doc, 'p3'));
      const retried = editor.focusOps[paste]();

      // assert
      expect(retried).toBe(true);
      expect(editor.focusOps.canPaste()).toBe(false);
      expect(p1.classList.contains(JSED_MARCHING_ANTS_CLASS)).toBe(false);
      expect(changes).toEqual([true, false]);
      editor.destroy();
    }
  );

  test.each(['pasteBefore', 'pasteAfter', 'pasteAppend'] as const)(
    '%s inside the cut element: clipboard kept',
    (paste) => {
      // arrange
      const doc = makeRoot(div({ id: 'd1' }, p({ id: 'p1' }, 'a')));
      const editor = createNullEditor(doc);
      editor.start();
      const parent = byId(doc, 'd1');
      editor.nav.FOCUS(parent);
      editor.focusOps.cut();
      editor.nav.FOCUS(byId(doc, 'p1'));
      const changes: boolean[] = [];
      editor.eventsEmitter.subscribe({ onClipboardChange: (has) => changes.push(has) });

      // act
      const pasted = editor.focusOps[paste]();

      // assert
      expect(pasted).toBe(false);
      expect(editor.focusOps.canPaste()).toBe(true);
      expect(parent.classList.contains(JSED_MARCHING_ANTS_CLASS)).toBe(true);
      expect(changes).toEqual([]);
      editor.destroy();
    }
  );

  test('refused paste: later mutation still cancels the cut', () => {
    // arrange
    const { editor, changes } = setup();
    editor.focusOps.cut();
    editor.focusOps.pasteAfter();

    // act
    editor.focusOps.delete();

    // assert
    expect(editor.focusOps.canPaste()).toBe(false);
    expect(changes).toEqual([true, false]);
    editor.destroy();
  });

  test.each(['pasteBefore', 'pasteAfter', 'pasteAppend'] as const)(
    '%s of a copy: no marching ants left',
    (paste) => {
      // arrange
      const { doc, editor, changes } = setup();
      editor.focusOps.copy();
      editor.nav.FOCUS(byId(doc, 'p2'));

      // act
      const pasted = editor.focusOps[paste]();

      // assert
      expect(pasted).toBe(true);
      expect(doc.root.querySelectorAll('p')).toHaveLength(3);
      expect(doc.root.querySelectorAll(`.${JSED_MARCHING_ANTS_CLASS}`)).toHaveLength(0);
      expect(changes).toEqual([true, false]);
      editor.destroy();
    }
  );

  test('listener copying during paste keeps the new clipboard', () => {
    // arrange
    const { doc, editor } = setup();
    editor.focusOps.cut();
    editor.nav.FOCUS(byId(doc, 'p2'));
    const p2 = byId(doc, 'p2');
    editor.eventsEmitter.subscribe({
      onElementChange: () => {
        editor.nav.FOCUS(p2);
        editor.focusOps.copy();
      }
    });

    // act
    const pasted = editor.focusOps.pasteAfter();

    // assert
    expect(pasted).toBe(true);
    expect(editor.focusOps.canPaste()).toBe(true);
    expect(p2.classList.contains(JSED_MARCHING_ANTS_CLASS)).toBe(true);
    editor.destroy();
  });
});
