import { describe, expect, test } from 'vitest';
import { withDefaultUniqueAttributes } from '../uniqueAttributes.js';

describe('withDefaultUniqueAttributes', () => {
  test('no extras', () => {
    // act
    const names = withDefaultUniqueAttributes([]);

    // assert
    expect(names).toEqual(['id']);
  });

  test('extras with repeats', () => {
    // act
    const names = withDefaultUniqueAttributes(['data-idable', 'id', 'data-idable']);

    // assert
    expect(names).toEqual(['id', 'data-idable']);
  });
});
