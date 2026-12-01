import type { Controller } from '../../controllers/controller.js';
import type { AppObject } from '../../types.js';
import type { RowBuilders, RowParams } from './model/RowBuilder.js';
import type { LayoutSlots, ViewLayouts } from './model/ViewLayout.js';
import type { DeclaredSlots, ViewSnapshot } from './model/ViewSnapshot.js';
import type { ViewSources } from './model/ViewSources.js';
import { connectActor, type AttachedViewActor } from './refresh/connectActor.js';

type OwnedViewActor<Snapshot, Event extends { type: string }> = AttachedViewActor<
  Snapshot,
  Event
> & {
  start(): void;
  stop(): void;
};

/**
 * Connect an actor owned by this AppObject (`STACK_MODE`).
 *
 * - Lifecycle: `onStart` calls `start()` and sends `STARTED`; `onExit` sends
 *   `EXITED` (unless `done` or `stopped`) and calls `stop()`. When
 *   `status === 'done'`, the AppObject exits with `snapshot.output`. Unhandled
 *   `BACK` calls `ctl.app.exit()` when current and the stack can go back.
 * - Rendering: a new snapshot triggers a full refresh. A `readable`
 *   source triggers a full refresh only when read by the menu list or a `slot`
 *   row param; otherwise it updates only changed layout params, placeholder,
 *   and input text, leaving the menu, actions, keys, settings, and focus
 *   intact, except for the focus rules below. A source that only `live` params
 *   read takes this path too: it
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
 *   (see `planRefresh`). It applies them again after start, resume and
 *   menu open, where Oneput moves focus, and after a row, action or send
 *   control sends its event, also when the snapshot stays the same. That
 *   needs no menu rebuild, except after a row in a view that does not set
 *   `clearInputAfterAction: false`. If a
 *   `live` param disables the focused row, menu focus moves to the first row
 *   that can have it, or to no row. While the active view gives `inputFocus`,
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
  const app = connectActor(ctl, actor, sources, layouts, {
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
  const app = connectActor(ctl, actor, sources, layouts, {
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
