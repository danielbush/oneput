/**
 * Reads {@link Pull} values for `FChild` and `Flex`, so that Svelte updates
 * the element when a value changes.
 */
import { createSubscriber } from 'svelte/reactivity';
import type { ElementDescription } from '../../lib/domSafety.js';
import { currentValue, isPull, type MaybePull, type Notifier, type Pull } from '../../lib/pull.js';
import type { AttrParams } from '../../types.js';

/**
 * Creates the read functions for one component. `notifier` is the `pull` of
 * its mount context.
 *
 * Call them in a `$derived` or in the template. Reading a `Pull` there also
 * subscribes to the `Pull` (if it has `subscribe`) and to `notifier`. Svelte
 * unsubscribes when the component stops using the `Pull` or unmounts. Static
 * values need no subscription. On the server, nothing is subscribed.
 *
 * These functions do not check that values are safe. Pass the results to
 * `checkedElement` and `checkedRichContent`.
 */
export function pullReader(notifier: Notifier) {
  // Reuse one subscriber per Pull. Some sources, such as Svelte stores, notify
  // as soon as you subscribe. Subscribing again on each read would then loop
  // forever.
  const subscribers = new WeakMap<Pull<unknown>, () => void>();

  function track(source: Pull<unknown>) {
    let subscribe = subscribers.get(source);
    if (!subscribe) {
      subscribe = createSubscriber((update) => {
        // Subscribe to the source first. If it throws, there is no notifier
        // listener to remove.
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

  /** Returns the input for `checkedElement`, with each `Pull` in `attr` read. */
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
