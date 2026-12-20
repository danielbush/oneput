import { describe, expect, test } from 'vitest';
import { JSED_MARCHING_ANTS_CLASS } from '../../core/taxonomy.js';
import { buildParent } from '../../../test/util.js';
import { removeArtifacts } from '../document.js';

function createParagraph(className: string, text = 'Cut target'): HTMLParagraphElement {
  const p = document.createElement('p');
  p.className = className;
  p.textContent = text;
  return p;
}

describe('removeArtifacts', () => {
  test('marching ants only: strips class and removes empty class attribute', () => {
    // arrange
    const target = createParagraph(JSED_MARCHING_ANTS_CLASS);
    const root = buildParent(target);

    // act
    removeArtifacts(root);

    // assert
    expect(target.classList.contains(JSED_MARCHING_ANTS_CLASS)).toBe(false);
    expect(target.hasAttribute('class')).toBe(false);
  });

  test('marching ants with authored class: preserves authored class', () => {
    // arrange
    const target = createParagraph(`author ${JSED_MARCHING_ANTS_CLASS}`);
    const root = buildParent(target);

    // act
    removeArtifacts(root);

    // assert
    expect(target.getAttribute('class')).toBe('author');
  });

  test('marching ants on root element: strips class and removes empty class attribute', () => {
    // arrange
    const root = createParagraph(JSED_MARCHING_ANTS_CLASS);

    // act
    removeArtifacts(root);

    // assert
    expect(root.classList.contains(JSED_MARCHING_ANTS_CLASS)).toBe(false);
    expect(root.hasAttribute('class')).toBe(false);
  });
});
