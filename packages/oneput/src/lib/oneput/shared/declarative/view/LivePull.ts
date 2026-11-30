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
