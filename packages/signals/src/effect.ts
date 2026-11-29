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
 * Run `fn` immediately, and again in a microtask after a signal that it reads
 * changes.
 *
 * - The effect tracks all the signals that `fn` reads. You do not list them.
 * - A synchronous write from `fn` to a signal that it reads does not run `fn`
 *   again.
 *
 * `fn` can return a cleanup function, which runs before the next run and on stop.
 * Returns a function that stops the effect.
 *
 * `subscribe(signal, onChange)` is different: it watches one specified signal,
 * does not call `onChange` at the start, and calls `onChange` after each change,
 * which includes a write that `onChange` makes.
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
