import { describe, expect, test } from 'vitest';
import { checkAttributes } from '../checkAttributes.js';

describe('checkAttributes', () => {
  test.each([
    ['plain class', { class: 'note' }, true],
    ['jsed inside a token', { class: 'my-jsed-note' }, true],
    ['jsed value, other attribute', { title: 'jsed-token' }, true],
    ['removed class', { class: null }, true],
    ['internal class', { class: 'jsed-token' }, false],
    ['internal class among others', { class: 'a\tjsed-anchor-token b' }, false],
    ['upper case name', { CLASS: 'jsed-ignore' }, false],
    ['event handler', { onclick: 'x()' }, false]
  ])('%s', (_case, values, expected) => {
    // arrange
    const element = document.createElement('span');

    // act
    const result = checkAttributes(element, values);

    // assert
    expect(result).toBe(expected);
  });
});
