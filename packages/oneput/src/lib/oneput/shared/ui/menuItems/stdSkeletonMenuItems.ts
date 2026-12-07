import { menuItem } from '../../../lib/builder.js';
import type { Menu, MenuItem } from '../../../types.js';

/**
 * Placeholder menu rows shown while real menu items load. Useful when
 * transitioning between AppObjects (`ctl.menu.setMenu({ id, items })`) or as
 * the debounce placeholder for an async menu (`setMenuItemsFnAsync`).
 *
 * Items are `canFilter: false` so typing never matches or highlights them, and
 * `ignored` so they never take focus.
 * Appearance comes from `oneput__menu-item-skeleton*` classes in
 * oneput-defaults.css.
 *
 * @param count number of placeholder rows (default 4)
 */
export function stdSkeletonMenuItems(count = 4): MenuItem[] {
  const widths = ['70%', '55%', '80%', '45%'];
  return Array.from({ length: count }, (_, i) =>
    menuItem({
      id: `oneput-skeleton-${i}`,
      canFilter: false,
      ignored: true,
      children: (b) => [
        b.fchild({ classes: ['oneput__menu-item-skeleton', 'oneput__menu-item-skeleton--circle'] }),
        b.fchild({
          classes: ['oneput__menu-item-skeleton', 'oneput__menu-item-skeleton--bar'],
          style: { width: widths[i % widths.length] }
        }),
        b.fchild({ classes: ['oneput__menu-item-skeleton', 'oneput__menu-item-skeleton--pill'] })
      ]
    })
  );
}

/** The `loading` menu that `setMenuLoading` and a declarative `menu.loading` show. */
export function loadingMenu(count = 10): Menu {
  return { id: 'loading', items: stdSkeletonMenuItems(count) };
}
