import { describe, expect, test } from 'vitest';
import { buildParent, identifyChildren } from '../../../../test/util';
import { isDeletedElement } from '../../../core/taxonomy';
import { redoUnwrapElement, undoUnwrapElement, unwrapElement } from '../unwrap';

describe('unwrapElement / undoUnwrapElement / redoUnwrapElement', () => {
  test('unwraps children into parent with start and end delete markers', () => {
    // arrange
    const before = document.createTextNode('before');
    const c1 = document.createElement('span');
    c1.id = 'c1';
    const c2 = document.createElement('strong');
    c2.id = 'c2';
    const el = document.createElement('em');
    el.id = 'target';
    el.append(c1, c2);
    const after = document.createTextNode('after');
    const parent = buildParent(before, el, after);

    // act
    const op = unwrapElement(el);

    // assert
    expect(op.action).toBe('unwrap-element');
    expect(op.element).toBe(el);
    expect(el.parentNode).toBeNull();
    expect(isDeletedElement(op.start)).toBe(true);
    expect(isDeletedElement(op.end)).toBe(true);
    expect(Array.from(parent.childNodes)).toEqual([before, op.start, c1, c2, op.end, after]);
    expect(identifyChildren(parent)).toEqual([
      '[nodeType=3:"before"]',
      '[deleted-element]',
      '[element:span#c1]',
      '[element:strong#c2]',
      '[deleted-element]',
      '[nodeType=3:"after"]'
    ]);
  });

  test('undo restores original element by identity with children and removes markers', () => {
    // arrange
    const before = document.createTextNode('before');
    const c1 = document.createElement('span');
    const c2 = document.createElement('strong');
    const el = document.createElement('em');
    el.append(c1, c2);
    const after = document.createTextNode('after');
    const parent = buildParent(before, el, after);
    const op = unwrapElement(el);

    // act
    undoUnwrapElement(op);

    // assert
    expect(Array.from(parent.childNodes)).toEqual([before, el, after]);
    expect(Array.from(el.childNodes)).toEqual([c1, c2]);
    expect(op.start.parentNode).toBeNull();
    expect(op.end.parentNode).toBeNull();
  });

  test('redo re-unwraps and restores markers', () => {
    // arrange
    const before = document.createTextNode('before');
    const c1 = document.createElement('span');
    const c2 = document.createElement('strong');
    const el = document.createElement('em');
    el.append(c1, c2);
    const after = document.createTextNode('after');
    const parent = buildParent(before, el, after);
    const op = unwrapElement(el);
    undoUnwrapElement(op);

    // act
    redoUnwrapElement(op);

    // assert
    expect(el.parentNode).toBeNull();
    expect(Array.from(el.childNodes)).toEqual([]);
    expect(Array.from(parent.childNodes)).toEqual([before, op.start, c1, c2, op.end, after]);
  });

  test('empty element round-trip (unwrap -> undo -> redo)', () => {
    // arrange
    const before = document.createTextNode('before');
    const el = document.createElement('em');
    const after = document.createTextNode('after');
    const parent = buildParent(before, el, after);

    // act
    const op = unwrapElement(el);
    const afterUnwrap = Array.from(parent.childNodes);
    undoUnwrapElement(op);
    const afterUndo = Array.from(parent.childNodes);
    redoUnwrapElement(op);
    const afterRedo = Array.from(parent.childNodes);

    // assert
    expect(afterUnwrap).toEqual([before, op.start, op.end, after]);
    expect(afterUndo).toEqual([before, el, after]);
    expect(afterRedo).toEqual([before, op.start, op.end, after]);
    expect(el.parentNode).toBeNull();
    expect(el.childNodes).toHaveLength(0);
  });

  test('undo restores element around nodes replaced between markers', () => {
    // arrange
    const before = document.createTextNode('before');
    const oldText = document.createTextNode('old');
    const el = document.createElement('em');
    el.append(oldText);
    const after = document.createTextNode('after');
    const parent = buildParent(before, el, after);
    const op = unwrapElement(el);
    const newText = document.createTextNode('new');
    const inserted = document.createElement('span');
    oldText.replaceWith(newText, inserted);

    // act
    undoUnwrapElement(op);

    // assert
    expect(Array.from(parent.childNodes)).toEqual([before, el, after]);
    expect(Array.from(el.childNodes)).toEqual([newText, inserted]);
    expect(oldText.parentNode).toBeNull();
    expect(op.start.parentNode).toBeNull();
    expect(op.end.parentNode).toBeNull();
  });
});
