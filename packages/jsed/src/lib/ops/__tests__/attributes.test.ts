import { describe, expect, test } from 'vitest';
import { moveAttributes, stripAttributes } from '../attributes.js';

describe('stripAttributes', () => {
  test('element and descendants', () => {
    // arrange
    const element = document.createElement('div');
    element.id = 'a';
    const child = element.appendChild(document.createElement('p'));
    child.id = 'b';
    child.className = 'keep';
    child.appendChild(document.createElement('em')).id = 'c';

    // act
    stripAttributes(element, ['id']);

    // assert
    expect(element.outerHTML).toBe('<div><p class="keep"><em></em></p></div>');
  });

  test('template content', () => {
    // arrange
    const element = document.createElement('div');
    const template = element.appendChild(document.createElement('template'));
    template.content.appendChild(document.createElement('p')).id = 'a';

    // act
    stripAttributes(element, ['id']);

    // assert
    expect(element.innerHTML).toBe('<template><p></p></template>');
  });
});

describe('moveAttributes', () => {
  test('present and absent names', () => {
    // arrange
    const from = document.createElement('p');
    from.id = 'a';
    const to = document.createElement('p');

    // act
    const moved = moveAttributes(from, to, ['id', 'data-idable']);

    // assert
    expect(moved).toEqual(['id']);
    expect(from.outerHTML).toBe('<p></p>');
    expect(to.outerHTML).toBe('<p id="a"></p>');
  });
});
