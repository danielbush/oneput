import { describe, expect, test } from 'vitest';
import { a, em, identify, makeRawRoot, s, strong, t } from '../../../test/util.js';
import { getElementChildren, getNextAuthoredSibling } from '../sibling.js';

const marker = '<template class="jsed-deleted jsed-ignore"></template>';

describe('getNextAuthoredSibling', () => {
  test.each([
    ['ANCHOR', [a()], '[element:strong]'],
    ['whitespace', [s()], '[element:strong]'],
    ['delete marker', [marker], '[element:strong]'],
    ['deleted token', [t('x', { deleted: true })], '[element:strong]'],
    ['run of ANCHORs, whitespace and markers', [a(), s(), marker, a()], '[element:strong]'],
    ['token', [a(), t('x')], 'x'],
    ['text', [a(), 'x'], '[nodeType=3:"x"]']
  ])('%s before strong', (_name, between, expected) => {
    // arrange
    const parent = makeRawRoot([em('a'), ...between, strong('b')].join(''));

    // act
    const next = getNextAuthoredSibling(parent.firstChild!);

    // assert
    expect(identify(next)).toBe(expected);
  });

  test('only ANCHOR and whitespace left', () => {
    // arrange
    const parent = makeRawRoot([em('a'), a(), s()].join(''));

    // act
    const next = getNextAuthoredSibling(parent.firstChild!);

    // assert
    expect(next).toBeNull();
  });

  test('includeStart: authored start', () => {
    // arrange
    const parent = makeRawRoot([em('a'), strong('b')].join(''));

    // act
    const next = getNextAuthoredSibling(parent.firstChild!, true);

    // assert
    expect(next).toBe(parent.firstChild);
  });

  test('includeStart: ANCHOR start', () => {
    // arrange
    const parent = makeRawRoot([a(), strong('b')].join(''));

    // act
    const next = getNextAuthoredSibling(parent.firstChild!, true);

    // assert
    expect(next).toBe(parent.lastChild);
  });
});

describe('getElementChildren', () => {
  test('skips delete markers and non-elements', () => {
    // arrange
    const parent = makeRawRoot([em('a'), marker, 'x', strong('b'), marker].join(''));

    // act
    const children = getElementChildren(parent);

    // assert
    expect(children.map(identify)).toEqual(['[element:em]', '[element:strong]']);
  });
});
