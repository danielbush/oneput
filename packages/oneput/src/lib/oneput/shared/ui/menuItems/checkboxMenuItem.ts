import type { Controller } from '../../../controllers/controller.js';
import type { MaybePull, Pull } from '../../../lib/pull.js';
import type { MenuItem } from '../../../types.js';
import { stdMenuItem, type StdMenuItemParams } from './stdMenuItem.js';

/** Give one of the two. */
type CheckboxState =
  /** Live checked state. */
  | { source: Pull<boolean>; checked?: never }
  /** Checked state at build time. */
  | { checked: boolean; source?: never };

export type CheckboxMenuItemParams = CheckboxState & {
  id: string;
  textContent: string;
  action: (c: Controller, checked: boolean) => void;
  closeMenuOnAction?: StdMenuItemParams['closeMenuOnAction'];
  /** Key binding shown on the right, e.g. `$mod+d`. See `stdMenuItem`. */
  bindingHint?: StdMenuItemParams['bindingHint'];
};

/**
 * Build a menu row with a checkbox. The row button has the role
 * `checkbox`, and `aria-checked` gives its state. The box is only a
 * picture of that state.
 *
 * With `checked`, the row shows that value. Rebuild the menu to show a new
 * value.
 *
 * With `source`, the row shows `source.get()` and updates after each click,
 * without a menu rebuild. `action` must write the new value before it
 * returns, so that `get()` reads it.
 *
 * Give `source.subscribe` only if something else can change the value, such as
 * a key binding. Use a rebuild for other things that the value changes, such
 * as preview content.
 */
export function checkboxMenuItem(params: CheckboxMenuItemParams): MenuItem {
  const { source } = params;
  const ariaChecked: MaybePull<string> = source
    ? {
        get: () => String(source.get()),
        // `bind` keeps `this` for a source that is a class instance.
        subscribe: source.subscribe?.bind(source)
      }
    : String(params.checked);

  return stdMenuItem({
    id: params.id,
    tag: 'button',
    attr: {
      type: 'button',
      role: 'checkbox',
      'aria-checked': ariaChecked
    },
    textContent: params.textContent,
    closeMenuOnAction: params.closeMenuOnAction,
    bindingHint: params.bindingHint,
    left: (b) => [
      b.fchild({
        id: params.id + '-indicator',
        tag: 'span',
        attr: { 'aria-hidden': 'true' },
        classes: ['oneput__checkbox-indicator']
      })
    ],
    action: (ctl: Controller) => {
      const checked = !(params.source ? params.source.get() : params.checked);
      params.action(ctl, checked);
      if (params.source) ctl.pull.notify();
    }
  });
}
