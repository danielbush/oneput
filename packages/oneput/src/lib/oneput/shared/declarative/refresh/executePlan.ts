import type { Controller } from '../../../controllers/controller.js';
import type { AppLayoutParams } from '../../../types.js';
import type { ViewEvent } from '../model/ViewEvent.js';
import type { RefreshPlan } from './RefreshPlan.js';

/** The machine's side of an action or the send control. */
export type Commands<Event extends ViewEvent> = {
  /** True when the machine can take the event now. */
  can(event: Event): boolean;
  /** Sends the event if the machine can take it. False when it does not. */
  accept(event: Event): boolean;
};

function paramsOf<Event extends ViewEvent>(
  { params, inputSend }: NonNullable<RefreshPlan<Event>['layout']>,
  { can, accept }: Commands<Event>
): AppLayoutParams {
  if (inputSend === undefined) return params;
  const { send } = inputSend;
  return {
    ...params,
    inputSend: { run: () => void accept(send), enabled: () => can(send) }
  };
}

/**
 * Write the plan to Oneput. The order matters:
 *
 * 1. Show a new layout component before its params. A child AppObject inherits
 *    the component, and Oneput shows it again on resume.
 * 2. Set the flags before the params: `setParams` is the one layout redraw.
 * 3. Set the menu before the focus, because `setMenu` runs the menu's focus
 *    rule. Menu focus on a row needs that row in the menu.
 *
 * The focus writes can send `ITEM_FOCUSED` (with `cause: 'programmatic'`) and
 * `INPUT_FOCUS_CHANGED`. They make no loop: a machine that moves to the state
 * it is in changes no focus field.
 */
export function executePlan<Event extends ViewEvent>(
  ctl: Controller,
  plan: RefreshPlan<Event>,
  commands: Commands<Event>
) {
  for (const error of plan.notify ?? []) ctl.notify(error);
  const layout = plan.layout && {
    create: plan.layout.create,
    params: paramsOf(plan.layout, commands)
  };
  if (layout?.create) ctl.ui.setLayout(layout.create(ctl, layout.params));
  if (plan.flags) ctl.app.applyFlags(plan.flags);
  if (layout) ctl.ui.setParams(layout.params);
  if (plan.placeholder) ctl.input.setPlaceholder(plan.placeholder.to);
  // The input owns its text. Writing the same text again can move the caret.
  if (plan.inputValue !== undefined && plan.inputValue !== ctl.input.getInputValue()) {
    void ctl.input.setInputValue(plan.inputValue);
  }
  if (plan.setMenu) ctl.menu.setMenu(plan.setMenu);
  if (plan.inputFocus === 'focused') ctl.input.focus();
  if (plan.inputFocus === 'blurred') ctl.input.blur();
  if (plan.focusItem !== undefined) ctl.menu.focusMenuItemById(plan.focusItem);
}
