import type { FlexChildBuilder } from '../../../lib/builder.js';
import type { Menu, MenuItem } from '../../../types.js';
import { stdMenuItem } from './stdMenuItem.js';

/**
 * Placeholder menu rows shown while real menu items load. Useful when
 * transitioning between AppObjects (`ctl.menu.setMenu({ id, items })`) or as
 * the debounce placeholder for an async menu (`setMenuItemsFnAsync`).
 *
 * Each row is a `stdMenuItem`, so it has a real row's height: circles in the
 * icon slots, and bars where the title and the detail go.
 *
 * Items are `canFilter: false` so typing never matches or highlights them, and
 * `ignored` so they never take focus. They are hidden from assistive technology.
 * Appearance comes from `oneput__skeleton-menu-item` and
 * `oneput__menu-item-skeleton*` classes in oneput-defaults.css.
 *
 * @param count number of placeholder rows (default 3)
 * @param options.detail adds a detail bar below each row's bar
 */
export function stdSkeletonMenuItems(count = 3, { detail = false } = {}): MenuItem[] {
  const circle = (b: FlexChildBuilder) => [
    b.fchild({ classes: ['oneput__menu-item-skeleton', 'oneput__menu-item-skeleton--circle'] })
  ];
  // A non-breaking space keeps a line of text's height; CSS draws the bar over it.
  const line = '\u00a0';
  return Array.from({ length: count }, (_, i) =>
    stdMenuItem({
      id: `oneput-skeleton-${i}`,
      classes: ['oneput__menu-item', 'oneput__skeleton-menu-item'],
      attr: { 'aria-hidden': 'true' },
      canFilter: false,
      ignored: true,
      left: circle,
      right: circle,
      textContent: line,
      bottom: detail ? { textContent: line } : undefined
    })
  );
}

/** A row count, or a count and whether rows have a detail bar. */
export type MenuLoading = number | { count?: number; detail?: boolean };

/** The `loading` menu that `setMenuLoading` and a declarative `menu.loading` show. */
export function loadingMenu(loading?: MenuLoading): Menu {
  const { count, detail } = typeof loading === 'number' ? { count: loading } : (loading ?? {});
  return { id: 'loading', items: stdSkeletonMenuItems(count, { detail }) };
}
