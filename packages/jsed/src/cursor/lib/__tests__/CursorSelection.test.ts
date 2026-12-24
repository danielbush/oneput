import { describe, test, expect } from 'vitest';
import {
  byId,
  em,
  findTokenByText,
  frag,
  identifyChildren,
  inlineStyleHack,
  makeRoot,
  p,
  s,
  t
} from '../../../test/util.js';
import { CursorSelection } from '../CursorSelection.js';
import { CursorState } from '../CursorState.js';
import type { JsedDocument } from '../../../JsedDocument.js';
import { Tokenizer } from '../../../lib/ops/Tokenizer.js';
import { EditorEventsEmitter } from '../../../editor/index.js';
import { UndoRecorder } from '../../../undo/index.js';
import { getValue } from '../../../lib/ops/token.js';
import { deleteElement } from '../../../lib/ops/focusable/remove.js';
import {
  JSED_ANCHOR_CLASS,
  JSED_SELECTION_CLASS,
  JSED_TOKEN_CLASS
} from '../../../lib/core/taxonomy.js';

function seed(doc: JsedDocument, el: HTMLElement): CursorSelection {
  const cursorState = new CursorState(
    el,
    doc,
    Tokenizer.createNull(doc.root),
    UndoRecorder.createNull(),
    () => {},
    () => {},
    EditorEventsEmitter.create()
  );
  return CursorSelection.create({
    cursor: cursorState,
    seed: el
  });
}

/**
 * Narrow tests for CursorSelection at the class level. These exercise
 * the wrapper grow/shrink mechanics directly rather than going through
 * Editor, because the behavior is DOM-shape sensitive and easier
 * to reason about at the TOKEN level.
 */

function tokens(doc: { root: HTMLElement }): HTMLElement[] {
  return Array.from(
    doc.root.querySelectorAll(`.${JSED_TOKEN_CLASS}, .${JSED_ANCHOR_CLASS}`)
  ) as HTMLElement[];
}

function headValue(selection: CursorSelection): string {
  return getValue(selection.getHead());
}

/** Returns the values of every TOKEN currently wrapped in a JSED_SELECTION_CLASS. */
function selectedTokenValues(doc: { root: HTMLElement }): string[] {
  const wrappers = Array.from(
    doc.root.querySelectorAll(`.${JSED_SELECTION_CLASS}`)
  ) as HTMLElement[];
  return wrappers.flatMap((w) =>
    Array.from(w.querySelectorAll(`.${JSED_TOKEN_CLASS}`)).map((el) => getValue(el as HTMLElement))
  );
}

/** Count SELECTION_WRAPPER's currently in the document. */
function wrapperCount(doc: { root: HTMLElement }): number {
  return doc.root.querySelectorAll(`.${JSED_SELECTION_CLASS}`).length;
}

describe('CursorSelection', () => {
  test('no grow', () => {
    // arrange
    const doc = makeRoot(p(t('a'), s(), t('b'), s(), t('c')));
    const [, , c] = tokens(doc);

    // act
    const selection = seed(doc, c);

    // assert
    expect(headValue(selection)).toBe('c');
    expect(selectedTokenValues(doc)).toEqual(['c']);
  });

  test('grow both ways - next direction', () => {
    // arrange
    const doc = makeRoot(p(t('a'), s(), t('b'), s(), t('c'), s(), t('d'), s(), t('e')));
    const [, , c] = tokens(doc);
    const selection = seed(doc, c);

    // act + assert — grow forward from c to e
    expect(selectedTokenValues(doc)).toEqual(['c']);

    selection.extendNext();
    expect(headValue(selection)).toBe('d');
    expect(selectedTokenValues(doc)).toEqual(['c', 'd']);

    selection.extendNext();
    expect(headValue(selection)).toBe('e');
    expect(selectedTokenValues(doc)).toEqual(['c', 'd', 'e']);

    // shrink back to c
    selection.extendPrevious();
    expect(headValue(selection)).toBe('d');
    expect(selectedTokenValues(doc)).toEqual(['c', 'd']);

    selection.extendPrevious();
    expect(headValue(selection)).toBe('c');
    expect(selectedTokenValues(doc)).toEqual(['c']);

    // continue past the anchor — should now grow backward
    selection.extendPrevious();
    expect(headValue(selection)).toBe('b');
    expect(selectedTokenValues(doc)).toEqual(['b', 'c']);

    selection.extendPrevious();
    expect(headValue(selection)).toBe('a');
    expect(selectedTokenValues(doc)).toEqual(['a', 'b', 'c']);
  });

  test('grow both ways - previous direction', () => {
    // arrange
    const doc = makeRoot(p(t('a'), s(), t('b'), s(), t('c'), s(), t('d'), s(), t('e')));
    const [, , c] = tokens(doc);
    const selection = seed(doc, c);

    // grow backward from c to a
    expect(selectedTokenValues(doc)).toEqual(['c']);

    selection.extendPrevious();
    expect(headValue(selection)).toBe('b');
    expect(selectedTokenValues(doc)).toEqual(['b', 'c']);

    selection.extendPrevious();
    expect(headValue(selection)).toBe('a');
    expect(selectedTokenValues(doc)).toEqual(['a', 'b', 'c']);

    // shrink forward back to c
    selection.extendNext();
    expect(headValue(selection)).toBe('b');
    expect(selectedTokenValues(doc)).toEqual(['b', 'c']);

    selection.extendNext();
    expect(headValue(selection)).toBe('c');
    expect(selectedTokenValues(doc)).toEqual(['c']);

    // continue past the anchor — should now grow forward
    selection.extendNext();
    expect(headValue(selection)).toBe('d');
    expect(selectedTokenValues(doc)).toEqual(['c', 'd']);

    selection.extendNext();
    expect(headValue(selection)).toBe('e');
    expect(selectedTokenValues(doc)).toEqual(['c', 'd', 'e']);
  });

  test('grow INLINE_FLOW - next direction', () => {
    // arrange
    const doc = makeRoot(
      p(
        t('a'),
        s(),
        t('b'),
        s(), // boudnary space, requires extra logic
        em(inlineStyleHack, t('c'), s(), t('d')),
        s(), // boundary space, requires extra logic
        t('e'),
        s(),
        t('f')
      )
    );
    expect(identifyChildren(doc.root.firstChild)).toEqual([
      'a',
      '[nodeType=3:" "]',
      'b',
      '[nodeType=3:" "]',
      '[element:em]',
      '[nodeType=3:" "]',
      'e',
      '[nodeType=3:" "]',
      'f'
    ]);
    const [a] = tokens(doc);
    const selection = seed(doc, a);

    expect(selectedTokenValues(doc)).toEqual(['a']);

    // act + assert
    selection.extendNext();
    expect(headValue(selection)).toBe('b');
    expect(selectedTokenValues(doc)).toEqual(['a', 'b']);

    selection.extendNext();
    expect(headValue(selection)).toBe('c');
    expect(selectedTokenValues(doc)).toEqual(['a', 'b', 'c']);

    selection.extendNext();
    expect(headValue(selection)).toBe('d');
    expect(selectedTokenValues(doc)).toEqual(['a', 'b', 'c', 'd']);

    selection.extendNext();
    expect(headValue(selection)).toBe('e');
    expect(selectedTokenValues(doc)).toEqual(['a', 'b', 'c', 'd', 'e']);

    selection.extendNext();
    expect(headValue(selection)).toBe('f');
    expect(selectedTokenValues(doc)).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);

    // Ok, let's look at what got sucked up and what didn't...

    expect(identifyChildren(doc.root.firstChild)).toEqual([
      '[selection]',
      '[element:em]',
      '[selection]'
    ]);

    // ...and let's look at the wrappers...

    const wrappers = doc.root.querySelectorAll(`.${JSED_SELECTION_CLASS}`);
    expect(wrappers.length).toBe(3);
    expect(identifyChildren(wrappers[0])).toEqual([
      'a',
      '[nodeType=3:" "]',
      'b',
      '[nodeType=3:" "]'
    ]);
    expect(identifyChildren(wrappers[1])).toEqual(['c', '[nodeType=3:" "]', 'd']);
    expect(identifyChildren(wrappers[2])).toEqual([
      '[nodeType=3:" "]',
      'e',
      '[nodeType=3:" "]',
      'f'
    ]);

    // shrink back across the em to the anchor
    selection.extendPrevious();
    expect(headValue(selection)).toBe('e');
    expect(selectedTokenValues(doc)).toEqual(['a', 'b', 'c', 'd', 'e']);

    selection.extendPrevious();
    expect(headValue(selection)).toBe('d');
    expect(selectedTokenValues(doc)).toEqual(['a', 'b', 'c', 'd']);

    selection.extendPrevious();
    expect(headValue(selection)).toBe('c');
    expect(selectedTokenValues(doc)).toEqual(['a', 'b', 'c']);

    selection.extendPrevious();
    expect(headValue(selection)).toBe('b');
    expect(selectedTokenValues(doc)).toEqual(['a', 'b']);

    selection.extendPrevious();
    expect(headValue(selection)).toBe('a');
    expect(selectedTokenValues(doc)).toEqual(['a']);

    // Everything is restored, 'a' is still selected:
    expect(identifyChildren(doc.root.firstChild)).toEqual([
      '[selection]', // we haven't canceled the selection yet
      '[nodeType=3:" "]',
      'b',
      '[nodeType=3:" "]',
      '[element:em]',
      '[nodeType=3:" "]',
      'e',
      '[nodeType=3:" "]',
      'f'
    ]);
  });

  test('grow INLINE_FLOW - previous', () => {
    // arrange
    const doc = makeRoot(
      p(
        t('a'),
        s(),
        t('b'),
        s(),
        em(inlineStyleHack, t('c'), s(), t('d')),
        s(),
        t('e'),
        s(),
        t('f')
      )
    );
    expect(identifyChildren(doc.root.firstChild)).toEqual([
      'a',
      '[nodeType=3:" "]',
      'b',
      '[nodeType=3:" "]',
      '[element:em]',
      '[nodeType=3:" "]',
      'e',
      '[nodeType=3:" "]',
      'f'
    ]);
    const all = tokens(doc);
    const f = all[5];
    const selection = seed(doc, f);

    expect(selectedTokenValues(doc)).toEqual(['f']);

    // act + assert — grow backward across the em and out
    selection.extendPrevious();
    expect(headValue(selection)).toBe('e');
    expect(selectedTokenValues(doc)).toEqual(['e', 'f']);

    selection.extendPrevious();
    expect(headValue(selection)).toBe('d');
    expect(selectedTokenValues(doc)).toEqual(['d', 'e', 'f']);

    selection.extendPrevious();
    expect(headValue(selection)).toBe('c');
    expect(selectedTokenValues(doc)).toEqual(['c', 'd', 'e', 'f']);

    selection.extendPrevious();
    expect(headValue(selection)).toBe('b');
    expect(selectedTokenValues(doc)).toEqual(['b', 'c', 'd', 'e', 'f']);

    selection.extendPrevious();
    expect(headValue(selection)).toBe('a');
    expect(selectedTokenValues(doc)).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);

    // Ok, let's look at what got sucked up and what didn't...

    expect(identifyChildren(doc.root.firstChild)).toEqual([
      '[selection]',
      '[element:em]',
      '[nodeType=3:" "]',
      '[selection]'
    ]);

    // ...and let's look at the wrappers...

    const wrappers = doc.root.querySelectorAll(`.${JSED_SELECTION_CLASS}`);
    expect(wrappers.length).toBe(3);
    expect(identifyChildren(wrappers[0])).toEqual([
      'a',
      '[nodeType=3:" "]',
      'b',
      '[nodeType=3:" "]'
    ]);
    expect(identifyChildren(wrappers[1])).toEqual(['c', '[nodeType=3:" "]', 'd']);
    expect(identifyChildren(wrappers[2])).toEqual(['e', '[nodeType=3:" "]', 'f']);

    // shrink forward back across the em to the anchor
    selection.extendNext();
    expect(headValue(selection)).toBe('b');
    expect(selectedTokenValues(doc)).toEqual(['b', 'c', 'd', 'e', 'f']);

    selection.extendNext();
    expect(headValue(selection)).toBe('c');
    expect(selectedTokenValues(doc)).toEqual(['c', 'd', 'e', 'f']);

    selection.extendNext();
    expect(headValue(selection)).toBe('d');
    expect(selectedTokenValues(doc)).toEqual(['d', 'e', 'f']);

    selection.extendNext();
    expect(headValue(selection)).toBe('e');
    expect(selectedTokenValues(doc)).toEqual(['e', 'f']);

    selection.extendNext();
    expect(headValue(selection)).toBe('f');
    expect(selectedTokenValues(doc)).toEqual(['f']);

    // Everything is restored, 'f' is still selected:
    expect(identifyChildren(doc.root.firstChild)).toEqual([
      'a',
      '[nodeType=3:" "]',
      'b',
      '[nodeType=3:" "]',
      '[element:em]',
      '[nodeType=3:" "]',
      'e',
      '[nodeType=3:" "]',
      '[selection]'
    ]);
  });

  test('grow both ways - next + cross line', () => {
    // arrange
    const doc = makeRoot(
      frag(
        //
        p(t('a'), s(), t('b')),
        p(t('c'), s(), t('d'))
      )
    );
    const [, b] = tokens(doc);
    const selection = seed(doc, b);

    // act + assert — seeded single wrapper in LINE 1
    expect(selectedTokenValues(doc)).toEqual(['b']);
    expect(wrapperCount(doc)).toBe(1);

    // cross into LINE 2 — a second wrapper opens in the new parent
    selection.extendNext();
    expect(headValue(selection)).toBe('c');
    expect(selectedTokenValues(doc)).toEqual(['b', 'c']);
    expect(wrapperCount(doc)).toBe(2);

    selection.extendNext();
    expect(headValue(selection)).toBe('d');
    expect(selectedTokenValues(doc)).toEqual(['b', 'c', 'd']);
    expect(wrapperCount(doc)).toBe(2);

    // shrink back across the boundary — far wrapper unwraps entirely
    selection.extendPrevious();
    expect(headValue(selection)).toBe('c');
    expect(selectedTokenValues(doc)).toEqual(['b', 'c']);
    expect(wrapperCount(doc)).toBe(2);

    selection.extendPrevious();
    expect(headValue(selection)).toBe('b');
    expect(selectedTokenValues(doc)).toEqual(['b']);
    expect(wrapperCount(doc)).toBe(1);
  });

  test('grow both ways = previous + cross line', () => {
    // arrange
    const doc = makeRoot(
      frag(
        //
        p(t('a'), s(), t('b')),
        p(t('c'), s(), t('d'))
      )
    );
    const [, , c] = tokens(doc);
    const selection = seed(doc, c);

    // act + assert
    expect(selectedTokenValues(doc)).toEqual(['c']);
    expect(wrapperCount(doc)).toBe(1);

    // cross back into LINE 1 — new wrapper opens there
    selection.extendPrevious();
    expect(headValue(selection)).toBe('b');
    expect(selectedTokenValues(doc)).toEqual(['b', 'c']);
    expect(wrapperCount(doc)).toBe(2);

    selection.extendPrevious();
    expect(headValue(selection)).toBe('a');
    expect(selectedTokenValues(doc)).toEqual(['a', 'b', 'c']);
    expect(wrapperCount(doc)).toBe(2);

    // shrink forward across the boundary
    selection.extendNext();
    expect(headValue(selection)).toBe('b');
    expect(selectedTokenValues(doc)).toEqual(['b', 'c']);
    expect(wrapperCount(doc)).toBe(2);

    selection.extendNext();
    expect(headValue(selection)).toBe('c');
    expect(selectedTokenValues(doc)).toEqual(['c']);
    expect(wrapperCount(doc)).toBe(1);
  });
});

describe('CursorSelection with a DELETE_MARKER beside a SEPARATOR', () => {
  test('seed: marker after TOKEN', () => {
    // arrange
    const doc = makeRoot(p(t('a'), em({ id: 'gone' }, 'x'), s(), t('b')));
    deleteElement(byId(doc, 'gone'));
    const a = findTokenByText(doc.root, 'a');

    // act
    seed(doc, a).collapse();

    // assert
    expect(identifyChildren(doc.root.firstChild)).toEqual([
      'a',
      '[deleted-element]',
      '[nodeType=3:" "]',
      'b'
    ]);
  });

  test('grow next: marker after TOKEN', () => {
    // arrange
    const doc = makeRoot(p(t('a'), s(), t('b'), em({ id: 'gone' }, 'x'), s(), t('c')));
    deleteElement(byId(doc, 'gone'));
    const a = findTokenByText(doc.root, 'a');
    const selection = seed(doc, a);

    // act
    selection.extendNext();
    selection.collapse();

    // assert
    expect(identifyChildren(doc.root.firstChild)).toEqual([
      'a',
      '[nodeType=3:" "]',
      'b',
      '[deleted-element]',
      '[nodeType=3:" "]',
      'c'
    ]);
  });

  test('grow next into new parent: marker before TOKEN', () => {
    // arrange
    const doc = makeRoot(p(em(inlineStyleHack, t('a')), s(), em({ id: 'gone' }, 'x'), t('b')));
    deleteElement(byId(doc, 'gone'));
    const a = findTokenByText(doc.root, 'a');
    const selection = seed(doc, a);

    // act
    selection.extendNext();
    selection.collapse();

    // assert
    expect(identifyChildren(doc.root.firstChild)).toEqual([
      '[element:em]',
      '[nodeType=3:" "]',
      '[deleted-element]',
      'b'
    ]);
    expect(identifyChildren(doc.root.firstChild?.firstChild)).toEqual(['a']);
  });
});
