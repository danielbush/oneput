import { describe, expect, test } from 'vitest';
import { byId, makeRoot } from '../../../../test/util.js';
import { JSED_MARCHING_ANTS_CLASS } from '../../../core/taxonomy.js';
import { cloneShell } from '../cloneShell.js';

describe('cloneShell', () => {
  test('drops children, keeps authored attributes', () => {
    // arrange
    const doc = makeRoot('<p id="p1" class="author" title="t">a<em>b</em></p>');

    // act
    const shell = cloneShell(byId(doc, 'p1'));

    // assert
    expect(shell.tagName).toBe('P');
    expect(shell.getAttribute('id')).toBeNull();
    expect(shell.className).toBe('author');
    expect(shell.title).toBe('t');
    expect(shell.childNodes).toHaveLength(0);
  });

  test('drops id and marching ants, original unchanged', () => {
    // arrange
    const html = `<p id="p1" class="${JSED_MARCHING_ANTS_CLASS}">a</p>`;
    const element = byId(makeRoot(html), 'p1');

    // act
    const shell = cloneShell(element);

    // assert
    expect(shell.tagName).toBe('P');
    expect(shell.getAttributeNames()).toEqual([]);
    expect(shell.childNodes).toHaveLength(0);
    expect(element.id).toBe('p1');
    expect(element.className).toBe(JSED_MARCHING_ANTS_CLASS);
    expect(element.textContent).toBe('a');
  });

  test('drops configured unique attributes', () => {
    // arrange
    const element = byId(makeRoot('<p id="p1" data-idable="u1" data-x="x">a</p>'), 'p1');

    // act
    const shell = cloneShell(element, ['id', 'data-idable']);

    // assert
    expect(shell.getAttributeNames()).toEqual(['data-x']);
    expect(element.getAttribute('data-idable')).toBe('u1');
  });
});
