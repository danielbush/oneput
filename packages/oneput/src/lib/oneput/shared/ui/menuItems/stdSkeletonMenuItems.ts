import { menuItem, type FlexChildBuilder } from '../../../lib/builder.js';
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
 * @param count number of placeholder rows (default 3)
 * @param options.detail adds a detail bar below each row's bar
 */
export function stdSkeletonMenuItems(count = 3, { detail = false } = {}): MenuItem[] {
  const bar = (b: FlexChildBuilder) =>
    b.fchild({ classes: ['oneput__menu-item-skeleton', 'oneput__menu-item-skeleton--bar'] });
  return Array.from({ length: count }, (_, i) =>
    menuItem({
      id: `oneput-skeleton-${i}`,
      canFilter: false,
      ignored: true,
      children: (b) => [
        b.fchild({ classes: ['oneput__menu-item-skeleton', 'oneput__menu-item-skeleton--circle'] }),
        detail
          ? b.vflex({
              classes: ['oneput__menu-item-skeleton-lines'],
              children: (b) => [
                bar(b),
                b.fchild({
                  classes: ['oneput__menu-item-skeleton', 'oneput__menu-item-skeleton--detail']
                })
              ]
            })
          : bar(b),
        b.fchild({ classes: ['oneput__menu-item-skeleton', 'oneput__menu-item-skeleton--pill'] })
      ]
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
