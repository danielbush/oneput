import type { MenuItem } from '../../../types.js';
import type { MaybePull } from '../../../lib/pull.js';
import { stdMenuItem, type StdMenuItemParams } from './stdMenuItem.js';

/**
 * A menu row that shows an information message in muted text. Menu focus skips
 * it and it has no action.
 *
 * - `msg`: the message. It wraps; it is not cut to one line.
 * - `detail` (optional): more text in the bottom section of the row.
 * - `icon`: the icon at the left.
 * - `params` (optional): more {@link StdMenuItemParams}, which override the defaults.
 */
export function infoMenuItem({
  id,
  msg,
  detail,
  icon,
  params = {}
}: {
  id: string;
  msg: MaybePull<string>;
  detail?: MaybePull<string>;
  icon: string;
  params?: Omit<StdMenuItemParams, 'id'>;
}): MenuItem {
  return {
    ...stdMenuItem({
      id,
      classes: ['oneput__menu-item', 'oneput__info-menu-item'],
      left: (b) => [b.icon(icon)],
      textContent: msg,
      bottom: detail === undefined ? undefined : { textContent: detail },
      ...params
    }),
    ignored: true
  };
}
