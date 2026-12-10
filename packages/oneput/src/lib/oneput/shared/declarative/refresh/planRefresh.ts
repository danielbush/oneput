import type { Result } from 'neverthrow';
import type { Menu } from '../../../types.js';
import type { ViewEvent } from '../model/ViewEvent.js';
import type { ResolvedView, ViewError } from '../view/ResolvedView.js';
import type { RefreshPlan, Shown } from './RefreshPlan.js';

/** The menu ID and row IDs: what the user sees as "the same rows". */
function rowKey(menu: Menu) {
  return JSON.stringify([menu.id, menu.items.map((item) => item && item.id)]);
}

/**
 * Plan a full refresh.
 *
 * - It always writes the flags, layout params, placeholder and controlled
 *   input text.
 * - It sets the menu only when its rows change (a new menu ID or new row IDs),
 *   which runs the menu's focus rule. The watch refresh that follows rebuilds
 *   the same rows from `menu()` and keeps the focus.
 * - It applies a focus field only when the field changes, so a redraw while
 *   the user types or moves focus does not take focus back. New rows also
 *   apply `focusItem`, because `setMenu` ran the menu's focus rule.
 * - After an error, the next source change does a full refresh. The rest of
 *   what the adapter showed stays.
 * - It does not give `current` for a view. The caller saves it after the
 *   writes, with the gates that it reads then.
 */
export function planRefresh<Event extends ViewEvent>(
  shown: Shown<Event>,
  next: Result<ResolvedView<Event>, ViewError>
): RefreshPlan<Event> {
  if (next.isErr()) return { notify: [next.error], nextShown: { current: undefined } };

  const view = next.value;
  const { layout, menu, actions, dynamicActions, settings, inputFocus, focusItem } = view;
  const rows = rowKey(menu);
  const rowsChanged = rows !== shown.rows;
  return {
    menu,
    actions,
    dynamicActions,
    layout: {
      create: layout.name === shown.layout ? undefined : layout.create,
      params: layout.params,
      inputSend: view.inputSend
    },
    flags: {
      enableFilter: settings.enableFilter,
      enableInputElement: settings.enableInputElement,
      enableMenuItemFocus: settings.enableMenuItemFocus,
      clearInputAfterAction: settings.clearInputAfterAction,
      // An `undefined` value would turn Back on again, so leave the key out.
      ...(settings.enableGoBack !== undefined && { enableGoBack: settings.enableGoBack }),
      // A view that gives `inputFocus` decides input focus when the menu opens.
      focusInputOnMenuOpen: inputFocus === undefined
    },
    placeholder: { to: view.placeholder },
    inputValue: view.inputValue,
    setMenu: rowsChanged ? menu : undefined,
    inputFocus: inputFocus === shown.focus.inputFocus ? undefined : inputFocus,
    focusItem: rowsChanged || focusItem !== shown.focus.focusItem ? focusItem : undefined,
    nextShown: {
      layout: layout.name,
      rows,
      focus: { inputFocus, focusItem }
    }
  };
}
