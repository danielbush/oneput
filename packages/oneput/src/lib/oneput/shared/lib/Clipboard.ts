import { ResultAsync } from 'neverthrow';

/**
 * Writes text to the system clipboard.
 *
 * `create` uses `navigator.clipboard`. It reads `navigator` only when you
 * write, so you can make one where there is no browser.
 *
 * `createNull` makes one with no browser. Give `error` to make each write
 * fail with that error, as when the browser refuses clipboard access.
 * `trackWrites` records the text of each write that succeeds.
 */
export class Clipboard {
  static create(): Clipboard {
    return new Clipboard((text) => navigator.clipboard.writeText(text));
  }

  static createNull({ error }: { error?: Error } = {}): Clipboard {
    return new Clipboard((/* text */) => (error ? Promise.reject(error) : Promise.resolve()));
  }

  private trackers: string[][] = [];

  private constructor(private writeToClipboard: (text: string) => Promise<void>) {}

  /** Write `text` to the clipboard. The error is the reason the write failed. */
  writeText(text: string): ResultAsync<void, Error> {
    return ResultAsync.fromPromise(
      Promise.resolve().then(() => this.writeToClipboard(text)),
      (e) => (e instanceof Error ? e : new Error(String(e)))
    ).map(() => {
      for (const writes of this.trackers) writes.push(text);
    });
  }

  /** Return a list that gets the text of each write that succeeds after this call. */
  trackWrites(): string[] {
    const writes: string[] = [];
    this.trackers.push(writes);
    return writes;
  }
}
