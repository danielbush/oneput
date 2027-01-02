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
 * Connect an actor that this AppObject owns (`STACK_MODE`).
 *
 * - Lifecycle: start sends `STARTED`; exit sends `EXITED` (unless the actor is `done` or
 *   `stopped`) and stops the actor. On `done`, the AppObject exits with `snapshot.output`.
 *   An unhandled `BACK` exits the AppObject when it is current and the stack can go back.
 * - Rendering: a new snapshot refreshes the whole view. A readable source refreshes it only if
 *   the menu list, footer or a `slot` row param reads it. Other sources update just the layout params,
 *   placeholder and input text. Menu, actions, keys and focus stay as they are. `live` params
 *   patch their own row in place.
 * - Errors: if reading a source throws, the user is notified and the current view stays.
 * - Focus: reports focus changes to the machine and applies the view's `inputFocus` and
 *   `menu.focusItem` after changes, starts, resumes, menu opens and commands. If a `live`
 *   param disables the focused row, focus moves to the next row that can take it.
 * - Unsupported: editor and claim views, menu update and claim release events.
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
    onDone() {},
    // The parent machine owns the actor and gets its errors.
    onActorError() {}
  });
  return app;
}
