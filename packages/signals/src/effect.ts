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
 * Run `fn` now, and again after a signal that it reads changes.
 *
 * `fn` can return a cleanup function, which runs before the next run and on stop.
 * Returns a function that stops the effect.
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
