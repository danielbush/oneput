import type { ReadableSource } from './interpreter.js';
import { effect, Signal } from '@oneput/signals';

/** Read the signal so that it tracks its sources. A throw shows on the view's own read. */
function track(signal: Signal.State<unknown> | Signal.Computed<unknown>) {
  try {
    signal.get();
  } catch {
    // The view reads the signal with `get`, which throws the same error there.
  }
}

/**
 * Read a signal as a Oneput readable source; mark it with `readable` in a view's sources. `subscribe` calls `onChange` in a
 * microtask after the signal changes. Once unsubscribed, a queued change does nothing.
 */
export function signalSource<T>(signal: Signal.State<T> | Signal.Computed<T>): ReadableSource<T> {
  return {
    get: () => signal.get(),
    subscribe(onChange) {
      let first = true;
      return effect(() => {
        track(signal);
        // The first run only starts to track the signal.
        if (first) {
          first = false;
          return;
        }
        // Signals that `onChange` reads must not become sources of this effect.
        Signal.subtle.untrack(onChange);
      });
    }
  };
}
