import { Signal } from "signal-polyfill";

function track(signal: Signal.State<unknown> | Signal.Computed<unknown>) {
  // Don't leak this read into an outer effect/computed tracking context.
  Signal.subtle.untrack(() => {
    try {
      signal.get();
    } catch {
      // Errors surface when the caller reads signal.get().
    }
  });
}

/**
 * Watch a single signal and call `onChange` in a microtask when it changes.
 * Silent on initial subscribe; rapid changes before the microtask coalesce
 * into one notification. Returns an `unsubscribe` function.
 *
 * Notifies on every change, including writes made inside `onChange` (and any
 * source invalidation on a `Signal.Computed`, even if its value is unchanged).
 * Errors thrown by a computed signal don't break the subscription; they
 * surface when you call `signal.get()`.
 *
 * Use `effect(fn)` instead when you want immediate execution, automatic
 * multi-signal tracking, and self-write suppression.
 */
export function subscribe<T>(
  signal: Signal.State<T> | Signal.Computed<T>,
  onChange: () => void,
): () => void {
  let stopped = false;
  const watcher = new Signal.subtle.Watcher(() => {
    // Watcher won't fire again until re-armed, so at most one microtask queues.
    queueMicrotask(() => {
      if (stopped) return;
      // Re-arm and track before calling onChange so writes inside it still notify.
      watcher.watch();
      track(signal);
      onChange();
    });
  });
  watcher.watch(signal);
  track(signal);
  return () => {
    stopped = true;
    watcher.unwatch(signal);
  };
}
