import type { Controller } from '../../../controllers/controller.js';
import { notifier } from '../../../lib/pull.js';
import type { AppObject } from '../../../types.js';
import type { RowBuilders, RowParams } from '../model/RowBuilder.js';
import type { LayoutSlots, ViewLayouts } from '../model/ViewLayout.js';
import type { DeclaredSlots, ViewSnapshot } from '../model/ViewSnapshot.js';
import type { ViewContext, ViewSources } from '../model/ViewSources.js';
import type { OneputEvent } from '../oneputEvents.js';
import { gatherReadables } from '../view/gatherReadables.js';
import { gatherInputFocus } from '../view/gatherViews.js';
import { resolveView } from '../view/resolveView.js';
import { Refresher } from './Refresher.js';
import { watchRefreshes } from './watchRefreshes.js';

export type AttachedViewActor<Snapshot, Event extends { type: string }> = {
  // Function-property syntax keeps `send` contravariant under strictFunctionTypes.
  send: (event: OneputEvent | Event) => void;
  getSnapshot(): Snapshot & {
    can(event: OneputEvent | Event): boolean;
    status?: string;
    output?: unknown;
  };
  subscribe(onChange: () => void, onError?: (error: unknown) => void): { unsubscribe(): void };
};

/** What differs between an owned and an attached actor. */
export type ActorLifecycle = {
  onStart(): void;
  onExit(): void;
  onBack(): void;
  onDone(output: unknown): void;
  /** Hears the actor's errors, when its owner handles them (see `watchRefreshes`). */
  onActorError?(error: unknown): void;
};

/**
 * Connect `AppObject` hooks to the actor's events, and its views to a {@link Refresher}.
 * The type parameters that describe the views stop here.
 *
 * Inference is the same in `appObjectActor` and `attachAppObjectActor`:
 * - `actor` gives `Snapshot` and `Event`; `sources` gives `Source`, `List` and `Builders`;
 *   `layouts` gives `Layouts`.
 * - `NoInfer` stops `sources` from also inferring `Snapshot` or `Event`.
 * - `Snapshot` is constrained, not intersected, so views with only undeclared slots fail;
 *   `DeclaredSlots` catches undeclared slots next to declared ones.
 */
export function connectActor<
  Event extends { type: string },
  Builders extends RowBuilders,
  Layouts extends ViewLayouts,
  Snapshot extends ViewSnapshot<Source, List, Event, RowParams<Builders>, LayoutSlots<Layouts>>,
  Source = Record<never, never>,
  List extends string = never
>(
  ctl: Controller,
  actor: AttachedViewActor<Snapshot, Event>,
  sources: ViewSources<NoInfer<Snapshot>, Source, List, NoInfer<Event>, Builders>,
  layouts: Layouts & DeclaredSlots<NoInfer<Snapshot>, NoInfer<Layouts>>,
  lifecycle: ActorLifecycle
): AppObject {
  const back = { type: 'BACK' } as const;
  let stopInputFocus = () => {};
  /** Notifies after a row sends its event. */
  const rowCommandSent = notifier();
  /** Notifies after an action or Send sends its event. */
  const commandSent = notifier();

  const sendIfCurrent = (event: OneputEvent | Event) => {
    if (ctl.app.isCurrent(app)) actor.send(event);
  };
  const activate = (event: Event) => {
    sendIfCurrent(event);
    rowCommandSent.notify();
  };
  /** Reads the bindings from their owner on each render; a change redraws (see `watchRefreshes`). */
  const context: ViewContext = {
    // Own keys only: an action ID such as 'toString' names no binding.
    bindingOf: (actionId) => {
      const bindings = ctl.keys.getCurrentBindings();
      return Object.hasOwn(bindings, actionId) ? bindings[actionId].bindings[0] : undefined;
    }
  };
  const refresher = new Refresher<Event>(ctl, {
    getSnapshot: () => actor.getSnapshot(),
    resolve() {
      const snapshot = actor.getSnapshot();
      return { snapshot, view: resolveView(snapshot, sources, layouts, { context, activate }) };
    },
    can: (event) => actor.getSnapshot().can(event),
    accept(event) {
      if (!ctl.app.isCurrent(app) || !actor.getSnapshot().can(event)) return false;
      actor.send(event);
      commandSent.notify();
      return true;
    }
  });
  /**
   * Run after the start or resume event, before Oneput's own input focus. A
   * view that gives `inputFocus` owns input focus: Oneput's focus would send
   * `INPUT_FOCUS_CHANGED` and move a `'blurred'` state before the refresh.
   * The event can exit or replace this AppObject; then the flags are not its.
   */
  const yieldInputFocus = () => {
    if (!ctl.app.isCurrent(app) || gatherInputFocus(actor.getSnapshot()) === undefined) return;
    ctl.app.applyFlags({ focusInputOnStart: false });
  };

  const app: AppObject = {
    menu: () => refresher.menu,
    // A function, so Oneput reads the actions and their keys again on each refresh.
    actions: () => refresher.actions,
    onStart() {
      refresher.forget();
      // Subscribe first: STARTED can exit this AppObject at once, and onExit
      // then unsubscribes.
      stopInputFocus = ctl.input.subscribeFocusChange((focused) =>
        sendIfCurrent({ type: 'INPUT_FOCUS_CHANGED', focused })
      );
      lifecycle.onStart();
      yieldInputFocus();
    },
    onSuspend() {
      actor.send({ type: 'SUSPENDED' });
    },
    onResume(result) {
      refresher.forget();
      actor.send({ type: 'RESUMED', result: result?.payload });
      yieldInputFocus();
    },
    onExit() {
      stopInputFocus();
      lifecycle.onExit();
    },
    hasBackLevel: () => actor.getSnapshot().can(back),
    onBack: lifecycle.onBack,
    onMenuItemFocus({ menuId, menuItem, index, cause }) {
      sendIfCurrent({ type: 'ITEM_FOCUSED', menuId, id: menuItem?.id, index, cause });
    },
    onMenuOpenChange({ open }) {
      sendIfCurrent({ type: 'MENU_OPEN_CHANGED', open });
    },
    onInputChange({ value }) {
      sendIfCurrent({ type: 'INPUT_CHANGED', value });
    },
    watch: () =>
      watchRefreshes(
        ctl,
        {
          actor,
          rowCommandSent,
          commandSent,
          readables: gatherReadables(sources),
          onActorError: lifecycle.onActorError
        },
        refresher
      ),
    onRefresh() {
      const { status, output } = actor.getSnapshot();
      if (status === 'done') {
        refresher.clearPending();
        lifecycle.onDone(output);
        return;
      }
      refresher.refresh();
    }
  };

  return app;
}
