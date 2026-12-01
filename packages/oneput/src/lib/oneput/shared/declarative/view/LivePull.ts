import type { Result } from 'neverthrow';
import type { ReadableSource } from '../model/Readable.js';
import { attempt, type ReadError } from './attempt.js';

/**
 * The `Pull` that `live` params share for one readable source. If the source
 * throws, `get` returns the last value that was read, because an error thrown
 * while Svelte renders would stop its update. `checkLive` reports the error.
 *
 * Must be a class instance: Svelte `$state` wraps a plain object in a new proxy
 * on each menu refresh, and `pullReader` would then subscribe again.
 */
export class LivePull<T> implements ReadableSource<T> {
  readonly #source: ReadableSource<T>;
  #last: T;

  constructor(source: ReadableSource<T>, initial: T) {
    this.#source = source;
    this.#last = initial;
  }

  /** Reads the source. Each successful read becomes the fallback of `get`. */
  sample(): Result<T, ReadError> {
    return attempt(() => this.#source.get()).map((value) => (this.#last = value));
  }

  // Arrow functions, so a builder can pass `get` or `subscribe` on its own.
  readonly get = (): T => this.sample().unwrapOr(this.#last);

  readonly subscribe = (onChange: () => void) => this.#source.subscribe(onChange);
}

const livePulls = new WeakMap<ReadableSource<unknown>, LivePull<unknown>>();

/**
 * The same {@link LivePull} on each call for one source object, or an error if the
 * source cannot be read now. It samples on each call and keeps the pull only after
 * the first successful read.
 */
export function livePullFor<T>(source: ReadableSource<T>): Result<LivePull<T>, ReadError> {
  const cached = livePulls.get(source) as LivePull<T> | undefined;
  if (cached) return cached.sample().map(() => cached);
  return attempt(() => source.get()).map((value) => {
    const pull = new LivePull(source, value);
    livePulls.set(source, pull as LivePull<unknown>);
    return pull;
  });
}
