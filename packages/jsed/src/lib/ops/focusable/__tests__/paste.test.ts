import { describe, expect, test } from 'vitest';
import { byId, div, frag, hr, makeRoot, p } from '../../../../test/util';
import {
  JSED_ANCHOR_CLASS,
  JSED_FOCUS_CLASS,
  JSED_MARCHING_ANTS_CLASS
} from '../../../core/taxonomy';
import {
  copyEmptyNext,
  copyEmptyPrevious,
  pasteCopyAfter,
  pasteCopyWithin,
  pasteWithin
} from '../paste';

describe('copyEmptyNext', () => {
  test('copies an empty FOCUSABLE after target with an ANCHOR when tag supports anchors', () => {
    // arrange
    const doc = makeRoot(p({ id: 'target', class: JSED_FOCUS_CLASS }, 'content'));
    const target = byId(doc, 'target');

    // act
    const empty = copyEmptyNext(target);

    // assert
    expect(empty).not.toBeNull();
    expect(target.nextElementSibling).toBe(empty);
    expect(empty?.tagName).toBe('P');
    expect(empty?.classList.contains(JSED_FOCUS_CLASS)).toBe(false);
    expect(empty?.querySelectorAll(`.${JSED_ANCHOR_CLASS}`)).toHaveLength(1);
    expect(empty?.textContent).toBe('');
  });

  test('copies an empty FOCUSABLE after target without an ANCHOR when tag does not support anchors', () => {
    // arrange
    const doc = makeRoot(div({ id: 'target', class: JSED_FOCUS_CLASS }, 'content'));
    const target = byId(doc, 'target');

    // act
    const empty = copyEmptyNext(target);

    // assert
    expect(empty).not.toBeNull();
    expect(target.nextElementSibling).toBe(empty);
    expect(empty?.tagName).toBe('DIV');
    expect(empty?.classList.contains(JSED_FOCUS_CLASS)).toBe(false);
    expect(empty?.querySelector(`.${JSED_ANCHOR_CLASS}`)).toBeNull();
    expect(empty?.textContent).toBe('');
  });
});

describe('copyEmptyPrevious', () => {
  test('copies an empty FOCUSABLE before target with an ANCHOR when tag supports anchors', () => {
    // arrange
    const doc = makeRoot(p({ id: 'target', class: JSED_FOCUS_CLASS }, 'content'));
    const target = byId(doc, 'target');

    // act
    const empty = copyEmptyPrevious(target);

    // assert
    expect(empty).not.toBeNull();
    expect(target.previousElementSibling).toBe(empty);
    expect(empty?.tagName).toBe('P');
    expect(empty?.classList.contains(JSED_FOCUS_CLASS)).toBe(false);
    expect(empty?.querySelectorAll(`.${JSED_ANCHOR_CLASS}`)).toHaveLength(1);
    expect(empty?.textContent).toBe('');
  });

  test('copies an empty FOCUSABLE before target without an ANCHOR when tag does not support anchors', () => {
    // arrange
    const doc = makeRoot(div({ id: 'target', class: JSED_FOCUS_CLASS }, 'content'));
    const target = byId(doc, 'target');

    // act
    const empty = copyEmptyPrevious(target);

    // assert
    expect(empty).not.toBeNull();
    expect(target.previousElementSibling).toBe(empty);
    expect(empty?.tagName).toBe('DIV');
    expect(empty?.classList.contains(JSED_FOCUS_CLASS)).toBe(false);
    expect(empty?.querySelector(`.${JSED_ANCHOR_CLASS}`)).toBeNull();
    expect(empty?.textContent).toBe('');
  });
});

test.each([copyEmptyNext, copyEmptyPrevious])('cut target: %s drops id and marker', (operation) => {
  // arrange
  const doc = makeRoot(p({ id: 'target', class: JSED_MARCHING_ANTS_CLASS }, 'content'));
  const target = byId(doc, 'target');

  // act
  const empty = operation(target);

  // assert
  expect(empty?.hasAttribute('id')).toBe(false);
  expect(empty?.classList.contains(JSED_MARCHING_ANTS_CLASS)).toBe(false);
  expect(target.classList.contains(JSED_MARCHING_ANTS_CLASS)).toBe(true);
});

describe('pasteCopyAfter', () => {
  test('strips unique attributes from the copy and descendants', () => {
    // arrange
    const doc = makeRoot('<p id="p1" data-idable="u1"><em id="e1" data-idable="u2">a</em></p>');
    const source = byId(doc, 'p1');

    // act
    const copy = pasteCopyAfter(source, source, ['id', 'data-idable'])!;

    // assert
    expect([copy, ...copy.querySelectorAll('*')].flatMap((el) => el.getAttributeNames())).toEqual(
      []
    );
    expect(source.querySelector('em')!.getAttribute('data-idable')).toBe('u2');
  });

  test('strips marching ants from the copy only', () => {
    // arrange
    const doc = makeRoot(p({ id: 'p1', class: JSED_MARCHING_ANTS_CLASS }, 'a'));
    const source = byId(doc, 'p1');

    // act
    const copy = pasteCopyAfter(source, source)!;

    // assert
    expect(copy.hasAttribute('class')).toBe(false);
    expect(source.classList.contains(JSED_MARCHING_ANTS_CLASS)).toBe(true);
  });

  test('strips unique attributes inside template content', () => {
    // arrange
    const doc = makeRoot(
      '<div id="d"><template><p id="inner" data-idable="u1">x</p></template></div>'
    );
    const source = byId(doc, 'd');

    // act
    const copy = pasteCopyAfter(source, source, ['id', 'data-idable'])!;

    // assert
    const inner = (el: Element) => el.querySelector('template')!.content.querySelector('p')!;
    expect(inner(copy).getAttributeNames()).toEqual([]);
    expect(inner(source).getAttributeNames()).toEqual(['id', 'data-idable']);
  });
});

describe('paste within a void element', () => {
  test.each([
    ['pasteWithin', pasteWithin],
    ['pasteCopyWithin', pasteCopyWithin]
  ] as const)('%s refused', (_name, paste) => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'source' }, 'content'), hr({ id: 'target' })));
    const source = byId(doc, 'source');
    const target = byId(doc, 'target');

    // act
    const pasted = paste(source, target);

    // assert
    expect(pasted).toBeNull();
    expect(target.childNodes).toHaveLength(0);
    expect(source.nextElementSibling).toBe(target);
  });
});
