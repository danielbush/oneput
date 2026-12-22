import { describe, expect, test } from 'vitest';
import { makeRoot } from '../../../test/util.js';
import { JSED_MARCHING_ANTS_CLASS } from '../../core/taxonomy.js';
import { removeMarchingAnts } from '../marchingAnts.js';

describe('removeMarchingAnts', () => {
  test.each([
    ['only class', JSED_MARCHING_ANTS_CLASS, null],
    ['authored class', `author ${JSED_MARCHING_ANTS_CLASS}`, 'author'],
    ['unmarked', '', '']
  ])('%s', (_name, classes, expectedClass) => {
    // arrange
    const element = makeRoot(`<p class="${classes}">a</p>`).root.firstElementChild as HTMLElement;

    // act
    removeMarchingAnts(element);

    // assert
    expect(element.getAttribute('class')).toBe(expectedClass);
    expect(element.textContent).toBe('a');
  });

  test('descendant', () => {
    // arrange
    const doc = makeRoot(`<div><p class="${JSED_MARCHING_ANTS_CLASS}">a</p></div>`);
    const element = doc.root.firstElementChild as HTMLElement;

    // act
    removeMarchingAnts(element);

    // assert
    expect(element.childNodes).toHaveLength(1);
    expect(element.firstElementChild?.tagName).toBe('P');
    expect(element.firstElementChild?.getAttribute('class')).toBeNull();
    expect(element.textContent).toBe('a');
  });
});
