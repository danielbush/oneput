import { describe, expect, test } from 'vitest';
import { JSED_MARCHING_ANTS_CLASS, JSED_TOKEN_FOCUS_CLASS } from '../../core/taxonomy.js';
import { buildParent } from '../../../test/util.js';
import { removeArtifacts } from '../document.js';

function createParagraph(className: string): HTMLParagraphElement {
  const p = document.createElement('p');
  p.className = className;
  p.textContent = 'Cut target';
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

  test('token focus on INLINE_OPAQUE: strips class', () => {
    // arrange
    const target = createParagraph(`author ${JSED_TOKEN_FOCUS_CLASS}`);
    const root = buildParent(target);

    // act
    removeArtifacts(root);

    // assert
    expect(target.className).toBe('author');
  });
});
