import type { ReadableSource } from './model/Readable.js';
import { subscribe, type Signal } from '@oneput/signals';

/**
 * Read a signal as a Oneput readable source; mark it with `readable` in a view's sources.
 * See `subscribe` in `@oneput/signals` for when `onChange` is called.
 */
export function signalSource<T>(signal: Signal.State<T> | Signal.Computed<T>): ReadableSource<T> {
  return {
    get: () => signal.get(),
    subscribe: (onChange) => subscribe(signal, onChange)
  };
}
