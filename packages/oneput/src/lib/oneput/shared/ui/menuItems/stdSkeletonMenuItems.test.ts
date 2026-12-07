import { expect, test } from 'vitest';
import { Controller } from '../../../controllers/controller.js';
import type { FChildParams, FlexParams, MenuItem } from '../../../types.js';
import { loadingMenu, stdSkeletonMenuItems } from './stdSkeletonMenuItems.js';

const skeleton = 'oneput__menu-item-skeleton';

/** The skeleton classes of a row, in order, with nested children in a list. */
function shapeOf(node: FlexParams | FChildParams): unknown {
  if ('children' in node && Array.isArray(node.children)) {
    return node.children.map((child) => shapeOf(child as FlexParams | FChildParams));
  }
  return node.classes?.find((name) => typeof name === 'string' && name.startsWith(`${skeleton}--`));
}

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
    ((row.children as FlexParams[])[1].children as FChildParams[]).find((child) =>
      child.classes?.includes(`${skeleton}--bar`)
    )
  );

  // assert
  expect(bars.every((bar) => bar !== undefined)).toBe(true);
  const withoutIds = bars.map((bar) => JSON.stringify({ ...bar, id: undefined }));
  expect(new Set(withoutIds).size).toBe(1);
});

test('a row without detail is a left circle, a middle bar and a right circle', () => {
  // act & assert
  expect(shapeOf(stdSkeletonMenuItems(1)[0])).toEqual([
    `${skeleton}--circle`,
    [`${skeleton}--bar`],
    `${skeleton}--circle`
  ]);
});

/** A row with a detail bar below its main bar. */
const detailShape = [
  `${skeleton}--circle`,
  [`${skeleton}--bar`, `${skeleton}--detail`],
  `${skeleton}--circle`
];

test('a row with detail has a detail bar below its bar, in a column', () => {
  // act
  const rows = stdSkeletonMenuItems(2, { detail: true });

  // assert
  expect(rows.map(shapeOf)).toEqual([detailShape, detailShape]);
  expect(rows.map((row) => (row.children as FlexParams[])[1].type)).toEqual(['vflex', 'vflex']);
});

test('detail false gives the plain rows', () => {
  // act & assert
  expect(stdSkeletonMenuItems(2, { detail: false })).toEqual(stdSkeletonMenuItems(2));
});

test.each([
  [{ detail: true }, 3],
  [{ count: 5, detail: true }, 5]
])('loadingMenu(%o) shows %i rows with detail', (loading, count) => {
  // act
  const rows = loadingMenu(loading).items as MenuItem[];

  // assert
  expect(rows.map(shapeOf)).toEqual(Array(count).fill(detailShape));
});

test.each([
  [undefined, 3, false],
  [2, 2, false],
  [{ detail: true }, 3, true]
] as const)('setMenuLoading(%o) shows %i rows, detail %s', (loading, count, detail) => {
  // arrange
  const ctl = Controller.createNull({ menuOpen: true });

  // act
  ctl.menu.setMenuLoading(loading);

  // assert
  const rows = ctl.currentProps.menuItems ?? [];
  expect(rows.map((row) => row.id)).toEqual(
    Array.from({ length: count }, (_, i) => `oneput-skeleton-${i}`)
  );
  expect(JSON.stringify(rows).includes(`${skeleton}--detail`)).toBe(detail);
  ctl._destroy();
});
