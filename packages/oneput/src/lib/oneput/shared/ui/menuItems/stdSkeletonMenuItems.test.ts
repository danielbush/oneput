import { expect, test } from 'vitest';
import { Controller } from '../../../controllers/controller.js';
import type { FChildParams, FlexParams, MenuItem } from '../../../types.js';
import { StdMenuItemIds } from './stdMenuItem.js';
import { loadingMenu, stdSkeletonMenuItems } from './stdSkeletonMenuItems.js';

type Node = FlexParams | FChildParams;

function find(node: Node, id: string): Node | undefined {
  if (node.id === id) return node;
  if (!('children' in node) || !Array.isArray(node.children)) return undefined;
  for (const child of node.children as Node[]) {
    const found = find(child, id);
    if (found) return found;
  }
  return undefined;
}

/** The `stdMenuItem` sections a skeleton row has, and what its icon slots hold. */
function shapeOf(row: MenuItem) {
  const ids = new StdMenuItemIds(row.id);
  const slot = (id: string) => (find(row, id) as FlexParams | undefined)?.children?.[0];
  return {
    std: row.classes?.includes('oneput__std-menu-item'),
    hidden: row.attr?.['aria-hidden'],
    left: (slot(ids.left) as FChildParams | undefined)?.classes,
    right: (slot(ids.right) as FChildParams | undefined)?.classes,
    title: find(row, ids.title) !== undefined,
    divider: find(row, ids.divider) !== undefined,
    bottom: find(row, ids.bottomCenter) !== undefined
  };
}

const circle = ['oneput__menu-item-skeleton', 'oneput__menu-item-skeleton--circle'];
const plainShape = {
  std: true,
  hidden: 'true',
  left: circle,
  right: circle,
  title: true,
  divider: false,
  bottom: false
};
const detailShape = { ...plainShape, divider: true, bottom: true };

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

test('every row is the same apart from its IDs', () => {
  // act
  const rows = stdSkeletonMenuItems(5, { detail: true }).map((row) =>
    JSON.stringify(row).replace(/oneput-skeleton-\d+/g, '')
  );

  // assert
  expect(new Set(rows).size).toBe(1);
});

test('a row without detail is a stdMenuItem with circles in its icon slots and no bottom', () => {
  // act & assert
  expect(shapeOf(stdSkeletonMenuItems(1)[0])).toEqual(plainShape);
});

test('a row with detail is a stdMenuItem with a divider and a bottom', () => {
  // act & assert
  expect(stdSkeletonMenuItems(2, { detail: true }).map(shapeOf)).toEqual([
    detailShape,
    detailShape
  ]);
});

test('detail false gives the plain rows', () => {
  // act & assert
  expect(JSON.stringify(stdSkeletonMenuItems(2, { detail: false }))).toBe(
    JSON.stringify(stdSkeletonMenuItems(2))
  );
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
  expect(rows.map((row) => shapeOf(row).bottom)).toEqual(Array(count).fill(detail));
  ctl._destroy();
});
