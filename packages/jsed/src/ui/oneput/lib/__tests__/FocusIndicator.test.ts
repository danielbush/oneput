import { describe, test, expect } from 'vitest';
import { FocusIndicator } from '../indicators/FocusIndicator.js';
import { JSED_IMPLICIT_CLASS } from '../../../../lib/core/taxonomy.js';

const badge = () => document.querySelector<HTMLElement>('.jsed-tag-indicator');

describe('FocusIndicator', () => {
  test('defaults to legacy', () => {
    // act
    const indicator = FocusIndicator.createNull();

    // assert
    expect(indicator.mode).toBe('legacy');
    indicator.destroy();
  });

  test.each([
    ['element', '', 'P'],
    ['implicit line', JSED_IMPLICIT_CLASS, 'implicit line']
  ])('label: %s', (_, className, label) => {
    // arrange
    const indicator = FocusIndicator.createNull();
    const p = document.createElement('p');
    p.className = className;
    indicator.showIndicator(true);

    // act
    indicator.setTarget(p);

    // assert
    expect(badge()?.innerText).toBe(label);
    indicator.destroy();
  });
});
