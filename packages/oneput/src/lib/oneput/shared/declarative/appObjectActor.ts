import type { Controller } from '../../controllers/controller.js';
import { coalesce } from '../../controllers/helpers/coalesce.js';
import type { AppActions, AppLayoutParams, AppObject, Menu } from '../../types.js';
import type { Readable } from './model/Readable.js';
import type { RowBuilders, RowParams } from './model/RowBuilder.js';
import type { LayoutSlots, ViewLayouts } from './model/ViewLayout.js';
import type { DeclaredSlots, ViewSnapshot } from './model/ViewSnapshot.js';
import type { ViewContext, ViewSources } from './model/ViewSources.js';
import type { ResolvedView } from './view/ResolvedView.js';
import { gatherReadables } from './view/gatherReadables.js';
import { gatherInputFocus } from './view/gatherViews.js';
import { resolveView } from './view/resolveView.js';
import type { OneputEvent } from './oneputEvents.js';

type AttachedViewActor<Snapshot, Event extends { type: string }> = {
  // Function-property syntax keeps `send` contravariant under strictFunctionTypes.
  send: (event: OneputEvent | Event) => void;
  getSnapshot(): Snapshot & {
    can(event: OneputEvent | Event): boolean;
    status?: string;
    output?: unknown;
  };
  subscribe(onChange: () => void): { unsubscribe(): void };
};

type OwnedViewActor<Snapshot, Event extends { type: string }> = AttachedViewActor<
  Snapshot,
  Event
> & {
  start(): void;
  stop(): void;
};

type ActorLifecycle = {
  onStart(): void;
  onExit(): void;
  onBack(): void;
  onDone(output: unknown): void;
};

/** The menu ID and row IDs: what the user sees as "the same rows". */
function rowKey(menu: Menu) {
  return JSON.stringify([menu.id, menu.items.map((item) => item && item.id)]);
}

function applyInputValue(ctl: Controller, { inputValue }: ResolvedView) {
  if (inputValue !== undefined && inputValue !== ctl.input.getInputValue()) {
    void ctl.input.setInputValue(inputValue);
  }
}

/**
 * Show the view. The view's focus rule applies only when its rows change (a
 * new menu ID or new row IDs); a redraw of the same rows keeps the focus where
 * the user had it.
 */
function applyView(
  ctl: Controller,
  view: ResolvedView,
  params: AppLayoutParams,
  rowsChanged: boolean
) {
  ctl.app.applyFlags({
    enableFilter: view.settings.enableFilter,
    enableInputElement: view.settings.enableInputElement,
    enableMenuItemFocus: view.settings.enableMenuItemFocus,
    clearInputAfterAction: view.settings.clearInputAfterAction,
    // A view that gives `inputFocus` decides input focus when the menu opens.
    focusInputOnMenuOpen: view.inputFocus === undefined
  });
  // The view gives all the params of this AppObject each time. This is the
  // one layout redraw per refresh.
  ctl.ui.setParams(params);
  ctl.input.setPlaceholder(view.placeholder);
  applyInputValue(ctl, view);
  // New rows: set the menu now, which runs the view's focus rule. The watch
  // refresh after onRefresh asks for 'none', so it keeps that focus. The same
  // rows: the watch refresh rebuilds them from menu() and keeps the focus.
  if (rowsChanged) ctl.menu.setMenu(view.menu);
}

/** The focus that the adapter last applied, to compare with the next view's. */
type ShownFocus = Pick<ResolvedView, 'inputFocus' | 'focusItem'>;

/**
 * Apply the view's focus fields only when they change, so a redraw while the
 * user types or moves focus does not take focus back. New rows also apply
 * `focusItem`, because `setMenu` ran the menu's focus rule. The caller forgets
 * the shown focus when Oneput moves focus, and after the user's command: a
 * click on a row blurs the input before the row runs, and the command's state
 * says where focus goes next. Programmatic menu
 * focus gives `ITEM_FOCUSED` with `cause: 'programmatic'`, and input focus
 * gives `INPUT_FOCUS_CHANGED`; a machine that moves to the state it is in
 * changes no field, thus they make no loop.
 */
function applyFocus(ctl: Controller, view: ResolvedView, shown: ShownFocus, rowsChanged: boolean) {
  if (view.inputFocus !== shown.inputFocus) {
    if (view.inputFocus === 'focused') ctl.input.focus();
    if (view.inputFocus === 'blurred') ctl.input.blur();
  }
  if (view.focusItem !== undefined && (rowsChanged || view.focusItem !== shown.focusItem)) {
    ctl.menu.focusMenuItemById(view.focusItem);
  }
}

/**
 * Connect an actor owned by this AppObject (`STACK_MODE`).
 *
 * - Lifecycle: `onStart` calls `start()` and sends `STARTED`; `onExit` sends
 *   `EXITED` (unless `done` or `stopped`) and calls `stop()`. When
 *   `status === 'done'`, the AppObject exits with `snapshot.output`. Unhandled
 *   `BACK` calls `ctl.app.exit()` when current and the stack can go back.
 * - Rendering: a new snapshot triggers a full refresh. A {@link Readable}
 *   source triggers a full refresh only when read by the menu list or a `slot`
 *   row param; otherwise it updates only changed layout params, placeholder,
 *   and input text, leaving the menu, actions, keys, settings, and focus
 *   intact. A source that only `live` params read takes this path too: it
 *   reports read errors and updates Send if its guard reads the source.
 *   If reading a source throws, the adapter notifies the user and keeps the
 *   current view. A source of a `live` param is the exception: the adapter
 *   notifies, and the other updates still apply.
 * - A full refresh switches the layout component when the view's layout
 *   changes, and uses `sources.menuItem.default` for rows without a named
 *   builder.
 * - A change of the view's input kind keeps the typed text.
 * - Bindings: `slot` functions read keys with `context.bindingOf`, and a
 *   `bindings-change` redraws, for example after a rebind.
 * - Focus: sends `ITEM_FOCUSED` and `INPUT_FOCUS_CHANGED` while current.
 *   Applies the view's `inputFocus` and `menu.focusItem` when they change
 *   (see {@link applyFocus}). It applies them again after start, resume and
 *   menu open, where Oneput moves focus, and after a row, action or send
 *   control sends its event. While the active view gives `inputFocus`,
 *   Oneput does not focus the input on start, resume or menu open: the view
 *   decides.
 * - Actions and the `inputSend` control send their event only while current
 *   and when the machine can take it; otherwise an action declines.
 * - Not supported: editor and claim views, and menu update and claim release
 *   events.
 */
export function appObjectActor<
  Event extends { type: string },
  Builders extends RowBuilders,
  Layouts extends ViewLayouts,
  Snapshot extends ViewSnapshot<Source, List, Event, RowParams<Builders>, LayoutSlots<Layouts>>,
  Source = Record<never, never>,
  List extends string = never
>(
  ctl: Controller,
  actor: OwnedViewActor<Snapshot, Event>,
  sources: ViewSources<NoInfer<Snapshot>, Source, List, NoInfer<Event>, Builders>,
  layouts: Layouts & DeclaredSlots<NoInfer<Snapshot>, NoInfer<Layouts>>
): AppObject {
  const back = { type: 'BACK' } as const;
  const app = createAppObjectActor(ctl, actor, sources, layouts, {
    onStart() {
      actor.start();
      actor.send({ type: 'STARTED' });
    },
    onExit() {
      const status = actor.getSnapshot().status;
      if (status !== 'done' && status !== 'stopped') actor.send({ type: 'EXITED' });
      // An action can exit while the actor still processes an event.
      queueMicrotask(() => actor.stop());
    },
    onBack() {
      if (actor.getSnapshot().status === 'done') return;
      const handled = actor.getSnapshot().can(back);
      actor.send(back);
      if (actor.getSnapshot().status === 'done') return;
      if (!handled && ctl.app.isCurrent(app) && ctl.app.canGoBack()) ctl.app.exit();
    },
    onDone(output) {
      if (ctl.app.isCurrent(app)) ctl.app.exit(output);
    }
  });
  return app;
}

/**
 * Attach a parent-owned actor to an AppObject (`ROUTED_DECL`).
 *
 * Shares rendering with {@link appObjectActor}, except the parent machine owns
 * the actor's lifecycle:
 * - `onStart` sends `STARTED` without calling `start()`.
 * - `onExit` does not send `EXITED` or call `stop()`.
 * - `onBack` sends `BACK` if current and active (`!done`, `!stopped`), and never calls `ctl.app.exit()`.
 * - When `status === 'done'`, skips redrawing and lets the parent's `onDone` transition.
 */
export function attachAppObjectActor<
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
  layouts: Layouts & DeclaredSlots<NoInfer<Snapshot>, NoInfer<Layouts>>
): AppObject {
  const app = createAppObjectActor(ctl, actor, sources, layouts, {
    onStart() {
      actor.send({ type: 'STARTED' });
    },
    onExit() {
      // The parent machine owns child termination; sending EXITED here could
      // trigger parent onDone and re-enter routing during external replacement.
    },
    onBack() {
      const status = actor.getSnapshot().status;
      if (ctl.app.isCurrent(app) && status !== 'done' && status !== 'stopped') {
        actor.send({ type: 'BACK' });
      }
    },
    onDone() {}
  });
  return app;
}

// Type inference invariants (shared across appObjectActor, attachAppObjectActor, and createAppObjectActor):
// - `actor` infers `Snapshot` and `Event`; `sources` infers `Source`, `List`, and `Builders`; `layouts` infers `Layouts`.
// - `NoInfer` stops `sources` from inferring `Snapshot` (from source callbacks) or `Event` (from row `send`).
// - Constraining `Snapshot` rather than intersecting rejects views with only undeclared slots;
//   `DeclaredSlots` catches undeclared slots alongside declared ones.
function createAppObjectActor<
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
  const sendIfCurrent = (event: OneputEvent | Event) => {
    if (ctl.app.isCurrent(app)) actor.send(event);
  };
  /**
   * Send the event of an action or the send control if the machine can take
   * it now. False when it does not. As for a row, the user's command applies
   * the view's focus again (see {@link applyFocus}).
   */
  const accept = (event: OneputEvent | Event) => {
    if (!ctl.app.isCurrent(app) || !actor.getSnapshot().can(event)) return false;
    actor.send(event);
    shownFocus = {};
    return true;
  };
  const back = { type: 'BACK' } as const;
  /** Reads the bindings from their owner on each render; a change redraws (see `watch`). */
  const context: ViewContext = {
    // Own keys only: an action ID such as 'toString' names no binding.
    bindingOf: (actionId) => {
      const bindings = ctl.keys.getCurrentBindings();
      return Object.hasOwn(bindings, actionId) ? bindings[actionId].bindings[0] : undefined;
    }
  };
  let menu: Menu = { id: '', items: [] };
  let actions: AppActions = {};
  let shownLayout: string | undefined;
  let shownRows: string | undefined;
  let shownFocus: ShownFocus = {};
  /**
   * Last rendered view along with its snapshot and layout inputs. Cleared on
   * start, resume, and failed full refreshes so the next source change
   * triggers a full refresh.
   */
  let shown:
    | { view: ResolvedView<Event>; snapshot: unknown; inputs: readonly unknown[] }
    | undefined;
  /** Pending refresh kind; a full refresh supersedes a value-only update. */
  let pending: 'none' | 'values' | 'full' = 'none';
  let stopInputFocus = () => {};
  /**
   * Oneput clears the menu and moves focus when this AppObject starts or
   * resumes, so the next refresh sets the rows and focus again.
   */
  const forgetShown = () => {
    shownRows = undefined;
    shownFocus = {};
    shown = undefined;
    pending = 'none';
  };
  const requestFull = (onChange: () => void) => {
    pending = 'full';
    onChange();
  };
  const paramsOf = ({ layout, inputSend }: ResolvedView<Event>): AppLayoutParams => {
    if (inputSend === undefined) return layout.params;
    const { send } = inputSend;
    return {
      ...layout.params,
      inputSend: {
        run: () => void accept(send),
        enabled: () => actor.getSnapshot().can(send)
      }
    };
  };
  // Include Send and Back availability: guards may read external state and change without a new snapshot.
  const layoutInputsOf = ({ layout, inputSend }: ResolvedView<Event>) => [
    ...layout.inputs,
    inputSend !== undefined && actor.getSnapshot().can(inputSend.send),
    ctl.app.canGoBack()
  ];
  /**
   * Apply changed layout params, placeholder, and input text without rebuilding
   * the menu. Falls back to a full `refresh` if there is no shown view or the
   * snapshot changed (meaning the active view itself may have changed).
   */
  const refreshValues = (refresh: () => void) => {
    if (shown === undefined || shown.snapshot !== actor.getSnapshot()) {
      refresh();
      return;
    }
    // A broken `live` source is reported, but does not stop the updates below.
    const live = shown.view.checkLive();
    if (live.isErr()) ctl.notify(live.error);
    const values = shown.view.readValues();
    if (values.isErr()) {
      ctl.notify(values.error);
      return;
    }
    const previous = shown;
    const view = { ...previous.view, ...values.value };
    const inputs = layoutInputsOf(view);
    shown = { ...previous, view, inputs };
    if (inputs.some((input, index) => !Object.is(input, previous.inputs[index]))) {
      ctl.ui.setParams(paramsOf(view));
    }
    if (view.placeholder !== previous.view.placeholder) ctl.input.setPlaceholder(view.placeholder);
    // Only sync controlled input if its own value changed, so unrelated updates keep the user's draft.
    if (view.inputValue !== previous.view.inputValue) applyInputValue(ctl, view);
  };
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
    menu: () => menu,
    // A function, so Oneput reads the actions and their keys again on each refresh.
    actions: () => actions,
    onStart() {
      forgetShown();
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
      forgetShown();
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
    onInputChange({ value }) {
      sendIfCurrent({ type: 'INPUT_CHANGED', value });
    },
    watch: () => [
      // XState (5.33.4) notifies with the same snapshot reference when a transition
      // changes nothing in it (e.g. an action that only writes a signal), so identity
      // comparison skips no-op transitions. Compare the snapshot reference rather than
      // only value/context/status: `spawnChild` updates `children` without changing those.
      {
        subscribe(onChange) {
          let previous = actor.getSnapshot();
          const subscription = actor.subscribe(() => {
            const next = actor.getSnapshot();
            if (next === previous) return;
            previous = next;
            requestFull(onChange);
          });
          return () => subscription.unsubscribe();
        }
      },
      // Oneput moves menu focus when the menu opens, and it cannot focus a
      // row while the menu is closed: apply the view's focus again.
      {
        subscribe: (onChange) =>
          ctl.events.on('menu-open-change', (open) => {
            if (!open) return;
            shownFocus = {};
            requestFull(onChange);
          })
      },
      // The keys that `bindingOf` reads. KeysController sends the event only
      // when the keys change, thus this refresh, which sets this AppObject's
      // keys again, does not send it again. The first refresh reads the keys
      // before Oneput sets this AppObject's actions; their event then redraws.
      { subscribe: (onChange) => ctl.events.on('bindings-change', () => requestFull(onChange)) },
      // Subscribe to every readable source so subscriptions stay fixed across view changes;
      // value-only updates apply directly instead of requesting a full refresh via `onChange`.
      {
        subscribe(onChange) {
          let watching = true;
          const requestValues = coalesce<void, void>({ merge: () => {} }, async () => {
            // Skip if this watch stopped or a full refresh superseded this update before it ran.
            if (!watching || pending !== 'values') return;
            pending = 'none';
            refreshValues(() => requestFull(onChange));
          });
          const stops = gatherReadables(sources).map((source) =>
            source.subscribe(() => {
              if (shown === undefined || shown.view.menuReadables.has(source)) {
                requestFull(onChange);
              } else if (pending !== 'full') {
                pending = 'values';
                void requestValues();
              }
            })
          );
          return () => {
            watching = false;
            for (const stop of stops) stop();
          };
        }
      }
    ],
    onRefresh() {
      pending = 'none';
      const snapshot = actor.getSnapshot();
      if (snapshot.status === 'done') {
        lifecycle.onDone(snapshot.output);
        return;
      }
      const rendered = resolveView(snapshot, sources, layouts, {
        context,
        activate: (event: Event) => {
          sendIfCurrent(event);
          shownFocus = {};
        }
      });
      if (rendered.isErr()) {
        shown = undefined;
        ctl.notify(rendered.error);
        return;
      }
      menu = rendered.value.menu;
      actions = Object.fromEntries(
        Object.entries(rendered.value.actions).map(([id, { send, binding }]) => [
          id,
          { action: () => send !== undefined && accept(send), binding }
        ])
      );
      const { name, create } = rendered.value.layout;
      const params = paramsOf(rendered.value);
      if (name !== shownLayout) {
        // Show the component; applyView sets its params. A child inherits it,
        // and Oneput shows it again when this AppObject resumes.
        ctl.ui.setLayout(create(ctl, params));
        shownLayout = name;
      }
      const rows = rowKey(rendered.value.menu);
      applyView(ctl, rendered.value, params, rows !== shownRows);
      applyFocus(ctl, rendered.value, shownFocus, rows !== shownRows);
      shownRows = rows;
      shownFocus = { inputFocus: rendered.value.inputFocus, focusItem: rendered.value.focusItem };
      shown = { view: rendered.value, snapshot, inputs: layoutInputsOf(rendered.value) };
    }
  };

  return app;
}
