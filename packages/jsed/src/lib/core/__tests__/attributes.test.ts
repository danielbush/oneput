import { describe, expect, test } from 'vitest';
import { authoredAttributes, checkAttributes } from '../attributes.js';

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

describe('authoredAttributes', () => {
  test('plain attributes', () => {
    // arrange
    const element = document.createElement('a');
    element.setAttribute('href', '/home');
    element.setAttribute('data-idable', '');

    // act
    const result = authoredAttributes(element);

    // assert
    expect(result).toEqual({ href: '/home', 'data-idable': '' });
  });

  test.each([
    ['internal classes only', 'jsed-focus jsed-marching-ants jsed-focus-sibling'],
    ['empty class', ''],
    ['whitespace class', '   ']
  ])('%s', (_case, className) => {
    // arrange
    const element = document.createElement('span');
    element.setAttribute('class', className);

    // act
    const result = authoredAttributes(element);

    // assert
    expect(result).toEqual({});
  });

  test('mixed classes', () => {
    // arrange
    const element = document.createElement('span');
    element.setAttribute('class', 'note jsed-focus highlight');

    // act
    const result = authoredAttributes(element);

    // assert
    expect(result).toEqual({ class: 'note highlight' });
  });

  test.each([
    ['indicator anchor only', 'anchor-name: --jsed-element-indicator;', {}],
    [
      'indicator anchor with authored style',
      'color: red; anchor-name: --jsed-element-indicator;',
      { style: 'color: red;' }
    ],
    ['authored style', 'color: red', { style: 'color: red' }]
  ])('%s', (_case, style, expected) => {
    // arrange
    const element = document.createElement('span');
    element.setAttribute('style', style);

    // act
    const result = authoredAttributes(element);

    // assert
    expect(result).toEqual(expected);
  });

  test('MathML style', () => {
    // arrange
    const element = document.createElementNS('http://www.w3.org/1998/Math/MathML', 'math');
    element.setAttribute('style', 'color: red');

    // act
    const result = authoredAttributes(element);

    // assert
    expect(result).toEqual({ style: 'color: red' });
  });

  test('no attributes', () => {
    // arrange
    const element = document.createElement('span');

    // act
    const result = authoredAttributes(element);

    // assert
    expect(result).toEqual({});
  });
});
