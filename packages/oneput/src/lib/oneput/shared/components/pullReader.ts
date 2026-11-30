/**
 * Reactive {@link Pull} readers for `FChild` and `Flex`, backed by Svelte 5's
 * `createSubscriber`.
 */
import { createSubscriber } from 'svelte/reactivity';
import type { ElementDescription } from '../../lib/domSafety.js';
import { currentValue, isPull, type MaybePull, type Notifier, type Pull } from '../../lib/pull.js';
import type { AttrParams } from '../../types.js';

/**
 * Creates per-component readers tied to `notifier` (`MountContext.pull`).
 *
 * Call inside `$derived` or template expressions: reading a `Pull` subscribes
 * to `source.subscribe` (if present) and `notifier`, and Svelte automatically
 * cleans up when the `Pull` is replaced or the component unmounts.
 *
 * Does not sanitise values — pass results through `checkedElement` / `checkedRichContent`.
 */
export function pullReader(notifier: Notifier) {
  // Cache one subscriber per Pull so sources that notify immediately on
  // subscribe (like Svelte stores) don't loop on re-reads.
  const subscribers = new WeakMap<Pull<unknown>, () => void>();

  function track(source: Pull<unknown>) {
    let subscribe = subscribers.get(source);
    if (!subscribe) {
      subscribe = createSubscriber((update) => {
        // Subscribe to source first so a throw can't leak a notifier listener.
        const offSource = source.subscribe?.(update);
        const offNotifier = notifier.subscribe(update);
        return () => {
          offNotifier();
          offSource?.();
        };
      });
      subscribers.set(source, subscribe);
    }
    subscribe();
  }

  function read<T>(value: MaybePull<T>): T {
    if (isPull(value)) track(value);
    return currentValue(value);
  }

  /** Unwraps any `Pull` values in `attr` before passing to `checkedElement`. */
  function readElement(
    params: Pick<ElementDescription, 'tag' | 'style'> & { attr?: AttrParams }
  ): ElementDescription {
    return {
      tag: params.tag,
      style: params.style,
      attr: Object.fromEntries(
        Object.entries(params.attr ?? {}).map(([name, value]) => [name, read(value)])
      )
    };
  }

  return { read, readElement };
}
