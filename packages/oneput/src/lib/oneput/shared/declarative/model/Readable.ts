import type { Pull } from '../../../lib/pull.js';

/**
 * Reactive external source (`get` + `subscribe`), e.g. `signalSource(signal)`.
 * Use it directly as a `slot` or `menu` entry in `ViewSources`.
 * The adapter subscribes to it and rebuilds the menu only when the menu list, footer or a
 * `slot` row param reads it; otherwise it updates only the layout and input. A
 * {@link live} row param updates its own row props. Return a new
 * object when a value changes—layout updates compare values with `Object.is` and
 * ignore in-place mutations.
 */
export type ReadableSource<T> = Required<Pull<T>>;

/** True for an object with `get` and `subscribe` functions. A snapshot function is not one. */
export function isReadableSource(value: unknown): value is ReadableSource<unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as ReadableSource<unknown>).get === 'function' &&
    typeof (value as ReadableSource<unknown>).subscribe === 'function'
  );
}
