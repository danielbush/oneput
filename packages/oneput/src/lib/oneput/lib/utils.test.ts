import { describe, expect, test } from 'vitest';
import { menuItem } from './builder.js';
import { cell } from './pull.js';
import { isFocusable } from './utils.js';

describe('isFocusable', () => {
  test('disabled Pull', () => {
    // arrange
    const disabled = cell(false);
    const item = menuItem({ attr: { disabled } });
    expect(isFocusable(item)).toBe(true);

    // act
    disabled.set(true);

    // assert
    expect(isFocusable(item)).toBe(false);
  });
});
