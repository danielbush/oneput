import { Signal } from "signal-polyfill";

/** Read the signal so that it tracks its sources. */
function track(signal: Signal.State<unknown> | Signal.Computed<unknown>) {
  // A tracking context of the caller must not get this signal as a source.
  Signal.subtle.untrack(() => {
    try {
      signal.get();
    } catch {
      // The caller gets the same error when the caller reads the signal.
    }
  });
}

/**
 * Watch one signal and call `onChange` after it changes.
 *
 * - The call to `subscribe` does not call `onChange`.
 * - `onChange` runs in a microtask. Changes made before that microtask give one call.
 * - Each later change gives a call, which includes a write that `onChange` makes.
 * - For a computed signal, a change to one of its sources counts as a change,
 *   also when the computed value stays the same.
 * - A computed signal that throws does not stop the subscription. Read the
 *   signal with `get` to get the error.
 *
 * Returns a function that stops the subscription. A call that is already queued
 * then does nothing.
 *
 * `effect(fn)` is different: it runs `fn` immediately, tracks all the signals
 * that `fn` reads, and ignores a synchronous write to a signal that it reads.
 */
export function subscribe<T>(
  signal: Signal.State<T> | Signal.Computed<T>,
  onChange: () => void,
): () => void {
  let stopped = false;
  const watcher = new Signal.subtle.Watcher(() => {
    // The watcher does not notify again until `watch` is called, so only one
    // microtask is queued.
    queueMicrotask(() => {
      if (stopped) return;
      // Re-arm and track first: `onChange` can write to the signal.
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
