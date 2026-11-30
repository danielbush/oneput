import type { Result } from 'neverthrow';
import type { Pull } from '../../../lib/pull.js';
import { attempt, type ReadError } from '../view/attempt.js';
import { LivePull } from '../view/LivePull.js';

/** Reactive external source (`get` + `subscribe`), e.g. an adapted signal. */
export type ReadableSource<T> = Required<Pull<T>>;

/** Branded wrapper for external reactive sources. Create with {@link readable}. */
export class Readable<T> {
  readonly #source: ReadableSource<T>;
  #pull?: LivePull<T>;

  private constructor(source: ReadableSource<T>) {
    this.#source = source;
  }

  static mark<T>(source: ReadableSource<T>): Readable<T> {
    return new Readable(source);
  }

  get source(): ReadableSource<T> {
    return this.#source;
  }

  /** The same `Pull` on each call, or an error if the source cannot be read now. */
  livePull(): Result<LivePull<T>, ReadError> {
    const pull = this.#pull;
    if (pull) return pull.sample().map(() => pull);
    return attempt(() => this.#source.get()).map(
      (value) => (this.#pull = new LivePull(this.#source, value))
    );
  }
}

/**
 * Wraps an external reactive source (`get` + `subscribe`) for use in `ViewSources`.
 * The adapter subscribes to it and rebuilds the menu only when the menu list or a
 * `slot` row param reads it; otherwise it updates only the layout and input. A
 * {@link live} row param updates its own row props. Return a new
 * object when a value changes—layout updates compare values with `Object.is` and
 * ignore in-place mutations.
 */
export function readable<T>(source: ReadableSource<T>): Readable<T> {
  return Readable.mark(source);
}

export function isReadable(source: unknown): source is Readable<unknown> {
  return (
    source instanceof Readable &&
    typeof source.source.get === 'function' &&
    typeof source.source.subscribe === 'function'
  );
}
