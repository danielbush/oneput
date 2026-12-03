import { describe, expect, test } from 'vitest';
import { infoRow } from '../infoRow.js';

describe('infoRow', () => {
  test.each([
    { icon: undefined, expectedIcon: 'Info' },
    { icon: 'Search', expectedIcon: 'Search' }
  ])('$expectedIcon icon', ({ icon, expectedIcon }) => {
    // arrange
    const row = { id: 'status', params: { text: 'Searching', icon } };

    // act
    const item = infoRow.build(row, () => {});

    // assert
    expect(item).toMatchObject({
      id: 'status',
      ignored: true,
      classes: expect.arrayContaining(['oneput__info-menu-item']),
      children: [
        {
          id: 'status-top',
          children: expect.arrayContaining([
            expect.objectContaining({
              id: 'status-left',
              children: [expect.objectContaining({ icon: expectedIcon })]
            }),
            expect.objectContaining({
              id: 'status-center',
              children: [expect.objectContaining({ textContent: 'Searching' })]
            })
          ])
        }
      ]
    });
    expect(item.action).toBeUndefined();
  });

  test('detail', () => {
    // arrange
    const row = { id: 'status', params: { text: 'Searching', detail: 'Page 2' } };

    // act
    const item = infoRow.build(row, () => {});

    // assert
    expect(item.children).toContainEqual(
      expect.objectContaining({
        id: 'status-bottom',
        children: expect.arrayContaining([
          expect.objectContaining({ id: 'status-bottom-center', textContent: 'Page 2' })
        ])
      })
    );
  });
});
