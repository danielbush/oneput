import type { Notifier, Pull } from '../../../../lib/pull.js';
import type { MountContext } from '../../../../types.js';

/**
 * Keeps `aria-checked` of a `checkbox` row in step with a pull source.
 *
 * The menu item does not set `aria-checked`, so a menu rebuild cannot put a
 * stale value back.
 *
 * It paints on mount, when `source` notifies, and when the instance's `pull`
 * notifier fires. The row never holds the widget: a rebuilt row is a new
 * object, but the widget from the first build stays on the node, so the row
 * reaches it through `ctl.pull`.
 */
export class PullCheckbox {
  /** `onMount` handler for the row. The cleanup it returns unsubscribes. */
  static onMount(source: Pull<boolean>) {
    return (node: HTMLElement, ctx: MountContext) =>
      new PullCheckbox(node, source, ctx.pull).destroy;
  }

  private unsubscribes: (() => void)[] = [];

  constructor(
    private row: HTMLElement,
    private source: Pull<boolean>,
    pull: Notifier
  ) {
    this.unsubscribes.push(pull.subscribe(this.paint));
    const offSource = this.source.subscribe?.(this.paint);
    if (offSource) this.unsubscribes.push(offSource);
    this.paint();
  }

  paint = () => {
    this.row.setAttribute('aria-checked', String(this.source.get()));
  };

  destroy = () => {
    for (const off of this.unsubscribes) off();
    this.unsubscribes = [];
  };
}
