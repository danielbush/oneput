import type { Controller } from '../../controllers/controller.js';
import type { Pull } from '../../lib/pull.js';
import type { AppObject } from '../../types.js';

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
 *
 *   With `key`, routeApp also remembers the last menu action of each menu
 *   for each key. Thus the `'last-action,first'` focus behaviour works when
 *   a route shows again with a new AppObject (for example after a BACK
 *   event). The memory compares keys as a Map does, thus use a primitive key
 *   (for example a state path). Without `key`, each new AppObject starts
 *   with no last menu actions. The memory stays for the lifetime of this
 *   routeApp call: `stop` (or the routed AppObject leaving the stack) drops
 *   it, and a new routeApp call starts empty.
 * @returns `{ stop }`, which detaches routeApp without changing the stack.
 */
export function routeApp<T, K = T>(
  ctl: Controller,
  source: Required<Pull<T>>,
  appFor: (value: T) => AppObject,
  key?: (value: T) => K
): { stop: () => void } {
  const keyOf = (value: T) => (key ? key(value) : value);
  const initial = source.get();
  let routed = appFor(initial);
  let routedKey = keyOf(initial);
  let stopped = false;
  // The last menu action ids of each route, by key. See `key` above.
  const menuMemory = new Map<unknown, Record<string, string>>();
  // Show `routed` in the place of the current AppObject.
  const show = () => {
    if (!key) {
      ctl.app.replace(routed);
      return;
    }
    let lastMenuActionIds = menuMemory.get(routedKey);
    if (!lastMenuActionIds) {
      lastMenuActionIds = {};
      menuMemory.set(routedKey, lastMenuActionIds);
    }
    ctl.app.replace(routed, { lastMenuActionIds });
  };
  // Hooks and app-change listeners can synchronously change the source.
  let transitioning = true;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    unsubscribeSource();
    unsubscribeApp();
  };

  const sync = () => {
    if (transitioning || stopped) return;
    transitioning = true;
    try {
      while (!stopped) {
        if (!ctl.app.contains(routed)) {
          stop();
          return;
        }
        if (!ctl.app.isCurrent(routed)) return;
        const value = source.get();
        const nextKey = keyOf(value);
        if (Object.is(routedKey, nextKey)) return;
        routed = appFor(value);
        routedKey = nextKey;
        show();
      }
    } finally {
      transitioning = false;
    }
  };

  const unsubscribeSource = source.subscribe(sync);
  const unsubscribeApp = ctl.events.on('app-change', sync);
  try {
    show();
    transitioning = false;
    sync();
  } catch (error) {
    // The caller gets no handle to detach with.
    stop();
    throw error;
  }
  return { stop };
}
