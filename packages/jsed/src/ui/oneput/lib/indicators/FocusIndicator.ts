import { getParent } from '../../../../lib/ops/token.js';
import { isImplicitLine, isToken } from '../../../../lib/core/taxonomy.js';
import type { FloatingTagIndicator } from './FloatingTagIndicator.js';
import { CSSFloatingTagIndicator } from './CSSFloatingTagIndicator.js';
import { LegacyFloatingTagIndicator } from './LegacyFloatingTagIndicator.js';

/**
 * Which renderer draws the badge. The two are mutually exclusive; `none` hides
 * the badge entirely.
 */
export type FocusIndicatorMode = 'none' | 'legacy' | 'css';

/**
 * Lets the host app choose what the badge shows for a FOCUSABLE; `defaultLabel`
 * is what jsed would show.
 */
export type FocusIndicatorLabelRenderer = (el: HTMLElement, defaultLabel: string) => string | Node;

/**
 * Shows the user where FOCUS is, as a badge floating over the focused element.
 *
 * This is the only layer that knows what the badge *means*. It resolves a TOKEN
 * to its parent FOCUSABLE, decides the label (the tag name, or `implicit line`
 * for an IMPLICIT_LINE, unless the host renders its own), and picks which {@link FloatingTagIndicator} renders
 * it. The renderers know nothing about FOCUS or the jsed taxonomy — they just
 * glue a label to an element.
 */
export class FocusIndicator {
  static create() {
    return new FocusIndicator(
      LegacyFloatingTagIndicator.create(),
      CSSFloatingTagIndicator.create()
    );
  }

  static createNull(opts?: { viewportHeight?: number }) {
    return new FocusIndicator(
      LegacyFloatingTagIndicator.createNull({ viewportHeight: opts?.viewportHeight }),
      CSSFloatingTagIndicator.createNull()
    );
  }

  /** The FOCUSABLE we're indicating on. */
  #element: HTMLElement | null = null;
  #showIndicator = false;
  #mode: FocusIndicatorMode = 'legacy';
  #labelRenderer: FocusIndicatorLabelRenderer | null = null;

  constructor(
    private legacy: FloatingTagIndicator,
    private css: FloatingTagIndicator
  ) {}

  get mode(): FocusIndicatorMode {
    return this.#mode;
  }

  /**
   * Switch renderer. The outgoing renderer is hidden and detached so two badges
   * can never be on screen at once.
   */
  setMode(mode: FocusIndicatorMode): void {
    if (mode === this.#mode) return;
    this.#active?.showIndicator(false);
    this.#active?.setTarget(null);
    this.#mode = mode;
    this.#sync();
  }

  /**
   * Point the badge at a FOCUSABLE. Pass a TOKEN and it indicates the TOKEN's
   * parent instead; `null` detaches the badge.
   */
  setTarget(el: HTMLElement | null): void {
    this.#element = el ? (isToken(el) ? getParent(el) : el) : null;
    this.#sync();
  }

  /** Use a host label; `null` restores the default. */
  setLabelRenderer(renderer: FocusIndicatorLabelRenderer | null): void {
    this.#labelRenderer = renderer;
    this.#sync();
  }

  /** Redraw the badge after something its label depends on has changed. */
  refresh(): void {
    this.#sync();
  }

  showIndicator(bool: boolean): void {
    if (bool === this.#showIndicator) return;
    this.#showIndicator = bool;
    this.#sync();
  }

  destroy(): void {
    this.legacy.destroy();
    this.css.destroy();
    this.#element = null;
    this.#showIndicator = false;
  }

  get #active(): FloatingTagIndicator | null {
    switch (this.#mode) {
      case 'legacy':
        return this.legacy;
      case 'css':
        return this.css;
      case 'none':
        return null;
    }
  }

  /** The host's label, or `defaultLabel` so that a failing renderer never interrupts an edit. */
  #resolveLabel(el: HTMLElement, defaultLabel: string): string | Node {
    if (!this.#labelRenderer) return defaultLabel;
    try {
      const label = this.#labelRenderer(el, defaultLabel);
      // Try the mount now: a hidden badge would only fail later, outside this guard.
      document
        .createElement('span')
        .append(typeof label === 'string' ? label : label.cloneNode(true));
      return label;
    } catch (error) {
      console.error(error);
      return defaultLabel;
    }
  }

  /** Push the current target, label, and visibility at the active renderer. */
  #sync(): void {
    const active = this.#active;
    if (!active) return;
    active.setTarget(this.#element);
    if (this.#element) {
      const defaultLabel = isImplicitLine(this.#element) ? 'implicit line' : this.#element.tagName;
      active.setLabel(this.#resolveLabel(this.#element, defaultLabel));
    }
    active.showIndicator(this.#showIndicator && !!this.#element);
  }
}
