import type { Result } from 'neverthrow';
import type { Controller } from '../../../controllers/controller.js';
import type { AppActions, Menu } from '../../../types.js';
import type { ReadableSource } from '../model/Readable.js';
import type { ViewEvent } from '../model/ViewEvent.js';
import type { ResolvedView, ViewError } from '../view/ResolvedView.js';
import { executePlan, type Commands } from './executePlan.js';
import { planRefresh } from './planRefresh.js';
import { planValues } from './planValues.js';
import type { Gates, RefreshPlan, Shown } from './RefreshPlan.js';

/** Starts each kind of refresh. */
type Schedule = { full: () => void; values: () => void };

/** The machine, as the refresher sees it. */
export type RefreshMachine<Event extends ViewEvent> = Commands<Event> & {
  getSnapshot(): unknown;
  /** Resolves the active view. `snapshot` is the one that it read. */
  resolve(): { snapshot: unknown; view: Result<ResolvedView<Event>, ViewError> };
};

/**
 * Runs each refresh: resolve the view, plan the writes, then execute them. It
 * owns what the adapter last showed, the published menu and actions, and which
 * kind of refresh is pending.
 */
export class Refresher<Event extends ViewEvent> {
  readonly #ctl: Controller;
  readonly #machine: RefreshMachine<Event>;
  #menu: Menu = { id: '', items: [] };
  #actions: AppActions = {};
  #shown: Shown<Event> = { focus: {} };
  /** A full refresh supersedes a value update. */
  #pending: 'none' | 'values' | 'full' = 'none';

  constructor(ctl: Controller, machine: RefreshMachine<Event>) {
    this.#ctl = ctl;
    this.#machine = machine;
  }

  get menu() {
    return this.#menu;
  }

  get actions() {
    return this.#actions;
  }

  /**
   * Call on start and resume. Oneput clears the menu and moves focus then, so
   * the next refresh sets the rows and focus again. The layout stays.
   */
  forget() {
    this.#shown = { layout: this.#shown.layout, focus: {} };
    this.clearPending();
  }

  /**
   * Make the next refresh, full or value, apply the view's focus again. Call it when Oneput
   * moves focus. `requestAfterCommand` also calls it: a click on a row blurs the input first,
   * and the command's state says where focus goes next.
   */
  forgetFocus() {
    this.#shown = { ...this.#shown, focus: {} };
  }

  clearPending() {
    this.#pending = 'none';
  }

  /** Mark a full refresh as pending, then call `schedule`. */
  requestFull(schedule: () => void) {
    this.#pending = 'full';
    schedule();
  }

  /** Request the refresh that a change to `source` needs. */
  requestFor(source: ReadableSource<unknown>, schedule: Schedule) {
    if (this.#shown.current?.view.menuReadables.has(source)) this.requestFull(schedule.full);
    else this.requestValues(schedule);
  }

  /** Request a value update, or a full refresh when no view is shown. */
  requestValues(schedule: Schedule) {
    if (this.#shown.current === undefined) {
      this.requestFull(schedule.full);
    } else if (this.#pending !== 'full') {
      this.#pending = 'values';
      schedule.values();
    }
  }

  /**
   * Request the refresh that applies the view's focus again after a command
   * from a key or Send. Oneput does not rebuild the menu for it.
   */
  requestAfterCommand(schedule: Schedule) {
    this.forgetFocus();
    this.requestValues(schedule);
  }

  /**
   * As {@link requestAfterCommand}, for a command from a row. With
   * `clearInputAfterAction`, Oneput rebuilds the menu after a row's action, and
   * the menu's focus rule then moves the focus. Only a full refresh keeps the
   * view's focus in that rebuild.
   */
  requestAfterRowCommand(schedule: Schedule) {
    if (this.#shown.current?.view.settings.clearInputAfterAction === false) {
      this.requestAfterCommand(schedule);
    } else {
      this.forgetFocus();
      this.requestFull(schedule.full);
    }
  }

  /** Do a full refresh. */
  refresh() {
    this.clearPending();
    const { snapshot, view } = this.#machine.resolve();
    this.#apply(planRefresh(this.#shown, view));
    // Read the gates after the writes: a layout factory can change what a guard reads.
    if (view.isOk()) {
      const current = { view: view.value, snapshot, gates: this.#gatesOf(view.value) };
      this.#shown = { ...this.#shown, current };
    }
  }

  /**
   * Do the pending value update, if a full refresh did not supersede it. Asks
   * for a full refresh instead when no view is shown, or when the snapshot
   * changed, because the active view can then differ.
   */
  refreshValues(scheduleFull: () => void) {
    if (this.#pending !== 'values') return;
    this.clearPending();
    const { current, focus } = this.#shown;
    if (current === undefined || current.snapshot !== this.#machine.getSnapshot()) {
      this.requestFull(scheduleFull);
      return;
    }
    const { view } = current;
    const live = view.checkLive();
    const values = view.readValues().map((values) => ({ values, gates: this.#gatesOf(view) }));
    this.#apply(planValues({ current, focus }, { live, values }));
    // A `live` param can disable the focused row, and no rebuild follows.
    this.#ctl.menu._leaveUnfocusableRow();
  }

  #gatesOf({ inputSend }: ResolvedView<Event>): Gates {
    return {
      canSend: inputSend !== undefined && this.#machine.can(inputSend.send),
      canGoBack: this.#ctl.app.canGoBack()
    };
  }

  /**
   * Publish before the writes, because a write can make Oneput read `menu()`
   * or `actions()`. Save after the writes, so the plan's fields win over a
   * `forget` that a write causes. The focus is the exception: a reset during
   * the writes stays, so the next refresh applies the view's focus.
   */
  #apply(plan: RefreshPlan<Event>) {
    if (plan.menu) this.#menu = plan.menu;
    if (plan.actions) this.#publishActions(plan.actions, plan.dynamicActions);
    const { focus } = this.#shown;
    executePlan(this.#ctl, plan, this.#machine);
    // Each reset makes a new `focus` object.
    const focusReset = this.#shown.focus !== focus;
    this.#shown = { ...this.#shown, ...plan.nextShown, ...(focusReset && { focus: {} }) };
  }

  #publishActions(
    actions: NonNullable<RefreshPlan<Event>['actions']>,
    dynamicActions?: AppActions
  ) {
    this.#actions = {
      ...dynamicActions,
      ...Object.fromEntries(
        Object.entries(actions).map(([id, { send, binding }]) => [
          id,
          { action: () => send !== undefined && this.#machine.accept(send), binding }
        ])
      )
    };
  }
}
