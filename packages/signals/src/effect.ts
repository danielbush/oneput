import { Signal } from "signal-polyfill";

let pending = false;

const watcher = new Signal.subtle.Watcher(() => {
  if (pending) return;
  pending = true;
  queueMicrotask(() => {
    pending = false;
    // Re-arm first: an effect that sets a signal must notify the watcher again.
    watcher.watch();
    for (const signal of watcher.getPending()) signal.get();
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
  const computed = new Signal.Computed(() => {
    cleanup?.();
    cleanup = fn();
  });
  watcher.watch(computed);
  computed.get();
  return () => {
    watcher.unwatch(computed);
    cleanup?.();
  };
}
