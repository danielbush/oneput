import { effect } from "../effect.js";
import { inspect, isDeepStrictEqual } from "node:util";

function formatValue(value: unknown): string {
  try {
    return JSON.stringify(value);
  } catch {
    return inspect(value);
  }
}

/** The value to wait for, or a test for it. */
export type Want<T> = T | ((value: T) => boolean);

const TIMEOUT_MS = 500;

/**
 * Wait until `read()` gives `want`, and give that value.
 *
 * Reads now and resolves at once if it matches. Otherwise `subscribe` says when
 * to read again, with no polling, and the wait fails after a short timeout with
 * `name` and the last value read. `name` names the state in the failure, for
 * example `status`; for a test function, say what holds, for example
 * `menu has CHAT_c`. `subscribe` returns its own unsubscribe.
 */
export function reach<T>(
  name: string,
  read: () => T,
  subscribe: (notify: () => void) => () => void,
  want: Want<T>,
  timeoutMs = TIMEOUT_MS,
): Promise<T> {
  const matches = (value: T) =>
    typeof want === "function"
      ? (want as (value: T) => boolean)(value)
      : isDeepStrictEqual(value, want);
  return new Promise((resolve, reject) => {
    let last = read();
    if (matches(last)) return resolve(last);
    let unsubscribe: (() => void) | undefined;
    const done = () => {
      clearTimeout(timer);
      // Subscribing can call `notify` before `unsubscribe` is set.
      queueMicrotask(() => unsubscribe?.());
    };
    const timer = setTimeout(() => {
      done();
      const wanted =
        typeof want === "function" ? `: ${name}` : ` ${formatValue(want)}`;
      reject(
        new Error(
          `${typeof want === "function" ? "never reached" : `${name} never reached`}${wanted} (last: ${formatValue(last)})`,
        ),
      );
    }, timeoutMs);
    unsubscribe = subscribe(() => {
      last = read();
      if (matches(last)) {
        done();
        resolve(last);
      }
    });
  });
}

/** `reach` for a signal: wait until it has `want`. */
export function reachSignal<T>(
  name: string,
  signal: { get(): T },
  want: Want<T>,
): Promise<T> {
  return reach(
    name,
    () => signal.get(),
    (notify) =>
      effect(() => {
        signal.get();
        notify();
      }),
    want,
  );
}
