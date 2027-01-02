import type { Controller } from '../../controllers/controller.js';
import type { Pull } from '../../lib/pull.js';
import type { AppObject } from '../../types.js';

export type RouteOptions = {
  /** Makes the AppObject to show when the route for the source's value cannot be made. */
  onError?: (error: unknown) => AppObject;
};

/** The route key while the `onError` AppObject is routed; no source value has it. */
const FAILED = Symbol('failed');

/**
 * Show the AppObject for the source's value, and replace it when the value
 * changes.
 *
 * The first routed AppObject replaces the current AppObject (the caller), so
 * it is the root when the caller was the root. It also works with no current
 * AppObject, and from inside the caller's `onStart`. A routed AppObject can run
 * children (STACK_MODE). While a child is current, routeApp waits; it routes
 * the latest value when its AppObject is current again.
 *
 * When its AppObject leaves the stack, routeApp stops both subscriptions. For
 * a routed root, an `exit()` (or Back) is a root exit: Oneput reports it to
 * `ctl.app.setOnRootExit`, which belongs to the app, not to routeApp. Routed
 * AppObjects should not call exit; the machine decides the flow. `stop`
 * detaches routeApp without changing the stack. If an error occurs
 * before routeApp returns, it detaches and throws the error again.
 *
 * With `onError`, an error from `source.get`, `key` or `appFor` routes the
 * `onError` AppObject instead. It stays until a later change of the source
 * gives a route again. Further errors keep it. If `onError` throws, routeApp
 * detaches and throws that error. Errors from `source.subscribe` and from
 * AppObject hooks are not given to `onError`.
 * See ROUTED_MODE in docs/CONCEPTS.md.
 *
 * @param ctl The Oneput controller.
 * @param source What routeApp follows, as a Pull. `get()` returns the value
 *   that routeApp gives to `appFor` now (for example, the state of a state
 *   machine). `subscribe(onChange)` calls `onChange` when that value changes
 *   and returns a function that unsubscribes. Wrap an XState actor in Pull:
 *   `get` returns `actor.getSnapshot()` (the value is the snapshot), and
 *   `subscribe` turns `actor.subscribe(...)` into a function that unsubscribes.
 * @param appFor Makes the AppObject for a value, for example from a map of
 *   state name to AppObject.
 * @param key Optional. Returns the part of `value` (what `source.get()`
 *   returned) that decides which AppObject to show, for example the state
 *   name. routeApp replaces the AppObject only when this part changes.
 *   `appFor` still gets all of `value`. Without `key`, routeApp compares all
 *   of `value` with Object.is. XState makes a new snapshot object on each
 *   change, so without `key` a context change in the same state also replaces
 *   the AppObject.
 * @param options Optional. `onError`, as above.
 * @returns `{ stop }`, which detaches routeApp without changing the stack.
 */
export function routeApp<T, K = T>(
  ctl: Controller,
  source: Required<Pull<T>>,
  appFor: (value: T) => AppObject,
  key?: (value: T) => K,
  { onError }: RouteOptions = {}
): { stop: () => void } {
  const keyOf = (value: T) => (key ? key(value) : value);
  let stopped = false;
  let unsubscribeSource = () => {};
  let unsubscribeApp = () => {};

  const stop = () => {
    if (stopped) return;
    stopped = true;
    unsubscribeSource();
    unsubscribeApp();
  };

  /** The route to change to, or `undefined` to keep the one with `shownKey`. */
  const nextRoute = (shownKey?: { key: unknown }) => {
    try {
      const value = source.get();
      const nextKey = keyOf(value);
      if (shownKey && Object.is(shownKey.key, nextKey)) return;
      return { app: appFor(value), key: nextKey };
    } catch (error) {
      if (!onError) throw error;
      if (shownKey?.key === FAILED) return;
      try {
        return { app: onError(error), key: FAILED };
      } catch (fatal) {
        stop();
        throw fatal;
      }
    }
  };

  // With no shown key, there is always a route (or a throw).
  let routed = nextRoute()!;
  // Hooks and app-change listeners can synchronously change the source.
  let transitioning = true;
  /** The source notified since its value was last read. */
  let notified = false;

  const sync = () => {
    if (transitioning || stopped) return;
    transitioning = true;
    try {
      while (!stopped) {
        if (!ctl.app.contains(routed.app)) {
          stop();
          return;
        }
        if (!ctl.app.isCurrent(routed.app)) return;
        // A failed route is tried again only for a new notification.
        if (routed.key === FAILED && !notified) return;
        notified = false;
        const next = nextRoute(routed);
        if (!next) return;
        routed = next;
        ctl.app.replace(routed.app);
      }
    } finally {
      transitioning = false;
    }
  };

  unsubscribeSource = source.subscribe(() => {
    notified = true;
    sync();
  });
  unsubscribeApp = ctl.events.on('app-change', sync);
  try {
    notified = false;
    ctl.app.replace(routed.app);
    transitioning = false;
    sync();
  } catch (error) {
    // The caller gets no handle to detach with.
    stop();
    throw error;
  }
  return { stop };
}
