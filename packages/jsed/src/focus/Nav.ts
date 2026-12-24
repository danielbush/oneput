import type { JsedDocument, JsedFocusRequestEvent } from '../types.js';
import {
  isFocusable,
  isSelectionWrapper,
  isToken,
  JSED_APP_ROOT_ID
} from '../lib/core/taxonomy.js';
import * as token from '../lib/ops/token.js';
import { addFocus, addFocusSibling, removeFocus, removeSiblingFocus } from '../lib/ops/focus.js';
import {
  findClosestFocusableAncestor,
  findFocusNear,
  findNextFocusable,
  findNextSiblingFocusable,
  findNextSiblingOrAncestorFocusable,
  findPreviousFocusable,
  findPreviousSiblingFocusable,
  findPreviousSiblingOrAncestorFocusable
} from '../lib/ops/focusable/find.js';
import { getParent } from '../lib/core/walk.js';
import { FocusChainNavigator } from './FocusChainNavigator.js';

export type OnRequestFocus = (evt: JsedFocusRequestEvent) => boolean;

export type NavError =
  | { type: 'no-token-under-focus' }
  | {
      /**
       * TODO: should we ever let this happen?
       */
      type: 'no-focus';
    };

/**
 * Manages the FOCUS.
 *
 * Each Nav instance owns its lifecycle: call `connect()` to start listening
 * for DOM events and `disconnect()` to stop. The optional `onRequestFocus`
 * is immutable — set once at construction.
 */
export class Nav {
  static create(doc: JsedDocument): Nav {
    return new Nav(doc);
  }

  static createNull(doc: JsedDocument): Nav {
    return new Nav(doc);
  }

  /**
   * The focus FOCUSABLE .  If a TOKEN is focused, this will be set to the parent
   * FOCUSABLE for that TOKEN.
   */
  #FOCUS?: HTMLElement;
  #connected = false;
  #focusChainNavigator: FocusChainNavigator;

  get document(): JsedDocument {
    return this.doc;
  }

  constructor(
    private doc: JsedDocument,
    private onRequestFocus?: OnRequestFocus,
    private onFocusChange?: (focus: HTMLElement) => void
  ) {
    this.#focusChainNavigator = FocusChainNavigator.create(this);
  }

  /**
   * Start listening for DOM events and show the element indicator.
   */
  connect({
    onRequestFocus,
    onFocusChange
  }: {
    onRequestFocus?: OnRequestFocus;
    onFocusChange?: (focus: HTMLElement) => void;
  } = {}) {
    this.onFocusChange = onFocusChange;
    this.onRequestFocus = onRequestFocus;
    if (this.#connected) return;
    this.#connected = true;
    this.doc.root.addEventListener<'mousedown'>('mousedown', this.handleElementClick);
  }

  /**
   * Stop listening for DOM events and hide the element indicator.
   */
  disconnect() {
    if (!this.#connected) return;
    this.#connected = false;
    this.doc.root.removeEventListener('mousedown', this.handleElementClick);
    this.#SIB_HIGHLIGHT_CLEAR();
    this.clearFocus();
  }

  /**
   * Disconnect and permanently tear down stuff.
   * The instance cannot be used after this.
   */
  destroy() {
    this.disconnect();
  }

  private handleElementClick = (evt: MouseEvent) => {
    const app_root_node = document.getElementById(JSED_APP_ROOT_ID);
    if (app_root_node) {
      const node = evt.target as Element;
      if (app_root_node.contains(node)) {
        return;
      }
    }
    // Prevent default actions like blurring the input in jsed-ui (assumes "mousedown").
    evt.preventDefault();
    this.REQUEST_FOCUS(evt.target);
  };

  // Actions

  getFocus(): HTMLElement | null {
    return this.#FOCUS ?? null;
  }

  /**
   * HTMLElement ancestors from FOCUS up through the document root (inclusive).
   *
   * Order is FOCUS-first, root-last. Empty when there is no FOCUS.
   */
  getAncestors(): HTMLElement[] {
    const focus = this.getFocus();
    if (!focus) {
      return [];
    }
    return this.#walkToRoot(focus);
  }

  /**
   * Focus chain from CURRENT_MARK up through the document root (inclusive).
   *
   * When FOCUS has moved up, CURRENT_MARK stays at the deepest remembered
   * descendant, so this path is longer than {@link getAncestors}. Order is
   * mark-first, root-last. Empty when there is no FOCUS.
   */
  getChain(): HTMLElement[] {
    const focus = this.getFocus();
    if (!focus) {
      return [];
    }
    const mark = this.#focusChainNavigator.getCurrentMark();
    const start = mark && focus.contains(mark) ? mark : focus;
    return this.#walkToRoot(start);
  }

  #walkToRoot(start: HTMLElement): HTMLElement[] {
    const root = this.doc.root;
    if (!root.contains(start)) {
      return [];
    }

    const chain: HTMLElement[] = [];
    for (let node: Node | null = start; node; node = getParent(node, root)) {
      if (node instanceof HTMLElement) {
        chain.push(node);
      }
    }
    return chain;
  }

  clearFocus(): void {
    if (this.#FOCUS) {
      removeFocus(this.#FOCUS);
      this.#FOCUS = undefined;
    }
  }

  #updateFocus(el: HTMLElement) {
    if (isToken(el)) {
      el = token.getParent(el);
    }
    if (!isFocusable(el)) {
      throw new Error('#updateFocus: expects a FOCUSABLE');
    }
    if (this.#FOCUS) {
      removeFocus(this.#FOCUS);
    }
    this.#FOCUS = el;
    addFocus(this.#FOCUS);
    if (el !== this.doc.root) {
      this.doc.viewportScroller.scrollIntoViewIfHidden(el);
    }
    this.#focusChainNavigator.handleFocusChange(this.#FOCUS);
    this.onFocusChange?.(this.#FOCUS!);
  }

  /**
   * Find next using depth first recursion.
   */
  REC_NEXT() {
    if (!this.#FOCUS) return;
    const next = findNextFocusable(this.#FOCUS, this.doc.root);
    if (next) {
      this.REQUEST_FOCUS(next);
    }
  }

  /**
   * Find previous using depth first recursion.
   */
  REC_PREV() {
    if (!this.#FOCUS) return;
    const previous = findPreviousFocusable(this.#FOCUS, this.doc.root);
    if (previous) {
      this.REQUEST_FOCUS(previous);
    }
  }

  /**
   * Find next sibling element if there is one.
   *
   * For ordinary FOCUSABLE siblings, `SIB_NEXT` / `SIB_PREV` traverse only same-parent siblings.
   * Supports DESCEND'ing FOCUS_TRANSPARENT's -- see FOCUS_TRANSPARENT_SIBLING.
   */
  SIB_NEXT() {
    if (!this.#FOCUS || this.#FOCUS === this.doc.root) return;
    const next = findNextSiblingFocusable(this.#FOCUS);
    if (next) {
      this.REQUEST_FOCUS(next);
      return;
    }
    return;
  }

  /**
   * Move to the next sibling FOCUSABLE; if the siblings are exhausted, climb to
   * the nearest ancestor that has a following FOCUSABLE and FOCUS that.
   *
   * Supports DESCEND'ing FOCUS_TRANSPARENT's -- see FOCUS_TRANSPARENT_SIBLING and {@link SIB_NEXT} and
   */
  SIB_NEXT_OR_UP() {
    if (!this.#FOCUS) return;
    if (this.#FOCUS === this.doc.root) {
      return;
    }

    const next = findNextSiblingOrAncestorFocusable(this.#FOCUS, this.doc.root);
    if (next) {
      this.REQUEST_FOCUS(next);
    }
  }

  /**
   * Find previous sibling element if there is one.
   *
   * See {@link SIB_NEXT}
   */
  SIB_PREV() {
    if (!this.#FOCUS || this.#FOCUS === this.doc.root) return;
    const previous = findPreviousSiblingFocusable(this.#FOCUS);
    if (previous) {
      this.REQUEST_FOCUS(previous);
      return;
    }
    return;
  }

  /**
   * Move to the previous sibling FOCUSABLE; if the previous siblings are
   * exhausted, climb to the nearest FOCUSABLE ancestor. The mirror of
   * {@link SIB_NEXT_OR_UP}, except parents *are* visited here.
   *
   * Climb order: land on a FOCUSABLE ancestor before considering that
   * ancestor's previous siblings (so the containing parent is visited). While
   * crossing FOCUS_TRANSPARENT ancestors, tunnel into a previous
   * FOCUS_TRANSPARENT sibling's last FOCUSABLE descendant (see
   * FOCUS_TRANSPARENT_SIBLING) so nested titles can step back to a parent
   * title without skipping to a distant FOCUSABLE.
   */
  SIB_PREV_OR_UP() {
    if (!this.#FOCUS) return;
    if (this.#FOCUS === this.doc.root) {
      return;
    }

    const previous = findPreviousSiblingOrAncestorFocusable(this.#FOCUS, this.doc.root);
    if (previous) {
      this.REQUEST_FOCUS(previous);
    }
  }

  /**
   * Find the next FOCUSABLE parent.
   *
   * FOCUS_TRANSPARENT ancestors are FOCUS_CANDIDATE's, so they remain part of
   * the FOCUS tree, but they are not valid places to land. UP skips past them
   * and lands on the first non-transparent FOCUSABLE ancestor.
   */
  UP(): void {
    if (!this.#FOCUS) return;
    const start = this.#FOCUS === this.doc.root ? null : this.#FOCUS.parentNode;
    const ancestor = findClosestFocusableAncestor(start, this.doc.root);
    if (ancestor) {
      this.REQUEST_FOCUS(ancestor);
    }
  }

  UP_CHAIN(): void {
    this.#focusChainNavigator.moveUp();
  }

  DOWN_CHAIN(): void {
    this.#focusChainNavigator.moveDown();
  }

  /**
   * Focus an element if it is an FOCUSABLE .
   */
  FOCUS(el: HTMLElement): void {
    this.#updateFocus(el);
    this.SIB_HIGHLIGHT();
  }

  /**
   * Move FOCUS near `near` when the FOCUS element is no longer in the
   * document; do nothing while it is. See {@link findFocusNear}.
   *
   * Ops that remove an element call this, for example `repairFocus(marker)`
   * after a delete, or `repairFocus(prior ?? marker)` when undo removes an
   * inserted element.
   */
  repairFocus(near: Node): void {
    if (this.getFocus()?.isConnected) return;
    this.FOCUS(findFocusNear(near, this.doc.root) ?? this.doc.root);
  }

  /**
   * Request FOCUS for an element `el`, if request is allow, focus.
   *
   * CURSOR is checked first. A SELECTION_WRAPPER stands for its parent.
   */
  REQUEST_FOCUS(el: Element | EventTarget | null): void {
    if (!el) {
      return;
    }
    // Resolve before asking: a listener may remove the wrapper.
    if (isSelectionWrapper(el as Node)) {
      el = (el as Element).parentElement;
    }
    // If there are no listeners, we'll assume ok = true.
    if (isFocusable(el)) {
      const ok =
        this.onRequestFocus?.({
          type: 'FOCUS_REQUEST',
          targetType: 'FOCUSABLE',
          element: el
        }) ?? true;
      if (ok) {
        this.FOCUS(el);
      }
      return;
    }
    if (isToken(el as Node)) {
      const htmlEl = el as HTMLElement;
      const ok =
        this.onRequestFocus?.({
          type: 'FOCUS_REQUEST',
          targetType: 'TOKEN',
          token: htmlEl,
          value: token.getValue(htmlEl)
        }) ?? true;
      if (ok) {
        this.FOCUS(htmlEl);
      }
    }
  }

  #SIB_HIGHLIGHT_CLEAR(): void {
    for (const sib of this.doc.SIB_HIGHLIGHT) {
      removeSiblingFocus(sib);
    }
    this.doc.SIB_HIGHLIGHT.clear();
  }

  /**
   * Highlight siblings of currently focused element.
   */
  SIB_HIGHLIGHT(): void {
    this.#SIB_HIGHLIGHT_CLEAR();
    const active = this.#FOCUS;
    if (!active || active === this.doc.root) return;
    const next = findNextSiblingFocusable(active);
    const prev = findPreviousSiblingFocusable(active);
    if (next) {
      addFocusSibling(next);
      this.doc.SIB_HIGHLIGHT.add(next);
    }
    if (prev) {
      addFocusSibling(prev);
      this.doc.SIB_HIGHLIGHT.add(prev);
    }
  }
}
