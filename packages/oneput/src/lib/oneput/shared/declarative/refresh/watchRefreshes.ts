import type { Controller } from '../../../controllers/controller.js';
import { coalesce } from '../../../controllers/helpers/coalesce.js';
import type { Subscribable } from '../../../lib/pull.js';
import type { ReadableSource } from '../model/Readable.js';
import type { ViewEvent } from '../model/ViewEvent.js';
import type { Refresher } from './Refresher.js';

type SnapshotActor = {
  getSnapshot(): unknown;
  subscribe(onChange: () => void, onError?: (error: unknown) => void): { unsubscribe(): void };
};

/**
 * The models for `AppObject.watch`: what makes the adapter refresh. Their
 * `onChange` schedules a full refresh. A value update does not call it.
 */
export function watchRefreshes<Event extends ViewEvent>(
  ctl: Controller,
  {
    actor,
    rowCommandSent,
    commandSent,
    readables,
    onActorError
  }: {
    actor: SnapshotActor;
    rowCommandSent: Subscribable;
    commandSent: Subscribable;
    readables: readonly ReadableSource<unknown>[];
    /** Give it when the actor's owner handles its errors; without it XState throws them. */
    onActorError?: (error: unknown) => void;
  },
  refresher: Refresher<Event>
): Subscribable[] {
  return [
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
          refresher.requestFull(onChange);
        }, onActorError);
        return () => subscription.unsubscribe();
      }
    },
    // Oneput moves menu focus when the menu opens, and it cannot focus a
    // row while the menu is closed: apply the view's focus again.
    {
      subscribe: (onChange) =>
        ctl.events.on('menu-open-change', (open) => {
          if (!open) return;
          refresher.forgetFocus();
          refresher.requestFull(onChange);
        })
    },
    // The keys that `bindingOf` reads. KeysController sends the event only
    // when the keys change, thus this refresh, which sets this AppObject's
    // keys again, does not send it again. The first refresh reads the keys
    // before Oneput sets this AppObject's actions; their event then redraws.
    {
      subscribe: (onChange) =>
        ctl.events.on('bindings-change', () => refresher.requestFull(onChange))
    },
    // Value updates. Subscribe to every readable source, so subscriptions stay
    // fixed across view changes. A command can keep the same snapshot and change
    // no source, thus it also requests a refresh, which applies the view's focus.
    {
      subscribe(onChange) {
        let watching = true;
        const updateValues = coalesce<void, void>({ merge: () => {} }, async () => {
          if (watching) refresher.refreshValues(onChange);
        });
        const schedule = { full: onChange, values: () => void updateValues() };
        const stops = readables.map((source) =>
          source.subscribe(() => refresher.requestFor(source, schedule))
        );
        stops.push(
          rowCommandSent.subscribe(() => refresher.requestAfterRowCommand(schedule)),
          commandSent.subscribe(() => refresher.requestAfterCommand(schedule))
        );
        return () => {
          watching = false;
          for (const stop of stops) stop();
        };
      }
    }
  ];
}
