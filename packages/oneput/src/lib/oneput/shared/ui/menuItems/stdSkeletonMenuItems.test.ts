import { expect, test } from 'vitest';
import type { FChildParams } from '../../../types.js';
import { loadingMenu, stdSkeletonMenuItems } from './stdSkeletonMenuItems.js';

test.each([
  ['stdSkeletonMenuItems', () => stdSkeletonMenuItems()],
  ['loadingMenu', () => loadingMenu().items]
])('%s shows 3 rows by default', (_, rows) => {
  // act & assert
  expect(rows().map((row) => row && row.id)).toEqual([
    'oneput-skeleton-0',
    'oneput-skeleton-1',
    'oneput-skeleton-2'
  ]);
});

test('every row has a bar of the same width', () => {
  // act
  const bars = stdSkeletonMenuItems(5).map((row) =>
    (row.children as FChildParams[]).find((child) =>
      child.classes?.includes('oneput__menu-item-skeleton--bar')
    )
  );

  // assert
  expect(bars.every((bar) => bar !== undefined)).toBe(true);
  const withoutIds = bars.map((bar) => JSON.stringify({ ...bar, id: undefined }));
  expect(new Set(withoutIds).size).toBe(1);
});
