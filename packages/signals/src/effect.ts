import { Signal } from "signal-polyfill";

let pending = false;

const watcher = new Signal.subtle.Watcher(() => {
  if (pending) return;
  pending = true;
  queueMicrotask(() => {
    pending = false;
    // Re-arm first: an effect that sets a signal must notify the watcher again.
    watcher.watch();
    const errors: unknown[] = [];
    for (const signal of watcher.getPending()) {
      try {
        signal.get();
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length === 1) throw errors[0];
    if (errors.length > 1) {
      throw new AggregateError(errors, "Multiple effects threw during flush");
    }
  });
});

/**
 * Signals (State and Computed) are purely lazy — they never do anything until someone reads them.
 * effect(fn) is the bridge from signals to the outside world: it runs a side effect (eg updating a DOM node)
 * immediately and re-runs it automatically whenever any signal it read changes.
 *
 * Run `fn` immediately, then re-run it in a microtask whenever any signal it
 * reads changes. `fn` may return a cleanup function (runs before each re-run
 * and on stop). Returns a `stop` function.
 *
 * Ignores synchronous writes back to signals `fn` is currently reading.
 * Use `subscribe(signal, onChange)` instead when you want a plain change
 * listener on one specific signal (silent on startup, notifies on every write).
 */
export function effect(fn: () => void | (() => void)): () => void {
  let cleanup: void | (() => void);
  const runCleanup = () => {
    const current = cleanup;
    cleanup = undefined;
    current?.();
  };
  let stopped = false;
  const computed = new Signal.Computed(() => {
    // A flush can still read an effect that an earlier effect stopped.
    if (stopped) return;
    runCleanup();
    cleanup = fn();
  });
  watcher.watch(computed);
  computed.get();
  return () => {
    stopped = true;
    watcher.unwatch(computed);
    runCleanup();
  };
}
