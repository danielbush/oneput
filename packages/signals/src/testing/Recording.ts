import { reach } from "./reach.js";

/**
 * What a test's callback was called with, in order.
 *
 * Pass `record` as the callback, then wait on `reachCount` to know it has been
 * called, with no polling.
 */
export class Recording<T> {
  readonly items: T[] = [];
  readonly #listeners = new Set<() => void>();

  /** Keep `item`, and tell whoever is waiting. */
  readonly record = (item: T): void => {
    this.items.push(item);
    for (const notify of [...this.#listeners]) notify();
  };

  /** Wait until at least `count` items are recorded; `name` says what they are. */
  reachCount(name: string, count: number): Promise<number> {
    return reach(
      name,
      () => this.items.length,
      (notify) => {
        this.#listeners.add(notify);
        return () => void this.#listeners.delete(notify);
      },
      (length) => length >= count,
    );
  }
}
