import { describe, expect, test } from 'vitest';
import { errorRow } from '../errorRow.js';

describe('errorRow', () => {
  test.each([
    { icon: undefined, copyIcon: undefined, expectedIcon: 'CircleAlert', expectedCopy: 'Copy' },
    { icon: 'X', copyIcon: 'Clipboard', expectedIcon: 'X', expectedCopy: 'Clipboard' }
  ])('$expectedIcon and $expectedCopy icons', ({ icon, copyIcon, expectedIcon, expectedCopy }) => {
    // arrange
    const row = {
      id: 'failure',
      params: { text: 'Load failed', detail: 'at load()', icon, copyIcon }
    };

    // act
    const item = errorRow.build(row, () => {});

    // assert
    expect(item).toMatchObject({
      id: 'failure',
      ignored: true,
      classes: expect.arrayContaining(['oneput__error-menu-item']),
      children: [
        {
          id: 'failure-top',
          children: expect.arrayContaining([
            expect.objectContaining({
              id: 'failure-left',
              children: [expect.objectContaining({ icon: expectedIcon })]
            }),
            expect.objectContaining({
              id: 'failure-center',
              children: [expect.objectContaining({ textContent: 'Load failed' })]
            }),
            expect.objectContaining({
              id: 'failure-right',
              children: expect.arrayContaining([
                expect.objectContaining({ id: 'failure-copy', icon: expectedCopy })
              ])
            })
          ])
        },
        { id: 'failure-divider' },
        {
          id: 'failure-bottom',
          children: expect.arrayContaining([
            expect.objectContaining({ id: 'failure-bottom-center', textContent: 'at load()' })
          ])
        }
      ]
    });
    expect(item.action).toBeUndefined();
  });
});
