import { isLineSibling, JSED_SELECTION_CLASS } from '../../lib/core/taxonomy.js';
import type { CursorState } from './CursorState.js';
import { isAnchorOnlyWrapper } from '../../lib/ops/selection.js';
import { getSeparatorAfter, getSeparatorBefore } from '../../lib/ops/space.js';

/**
 * A growing range of LINE_SIBLING's, visually represented by
 * SELECTION_WRAPPER elements inserted as direct parents of contiguous
 * TOKEN runs.
 *
 * - creates new segments (wrappers (isSelectionWrapper)) when parentNode changes
 * - wrappers suck in what the CURSOR lands on and possibly trailing SEPARATOR's
 * - this means there could be gaps - things at the edges before or after a
 * FOCUSABLE boundary that aren't included in the selection, but these thigns
 * are probably exotic :D
 * - we use a real CURSOR - this solves finding the next LINE_SIBLING but also ensures things are tokenized
 *
 * Terminology
 *
 * - `head` is driven by the cursor.
 * - `anchor` is initial starting point (constant)
 *
 * ```
 *   (anchor) A|------------->> (head)
 *   (head)   <<-------------|A (anchor)
 * ```
 *
 * - `front`/`back` are always document-order:
 *
 * ```
 *   (front) A|------------->> (back)
 *   (front) <<-------------|A (back)
 * ```
 *
 */
export class CursorSelection {
  static create(params: { cursor: CursorState; seed: HTMLElement }): CursorSelection {
    return new CursorSelection(params.cursor, params.seed);
  }

  /** Ordered front → back, one per contiguous same-parent run. */
  private wrappers: HTMLElement[] = [];

  constructor(
    private headCursor: CursorState,
    private anchor: HTMLElement
  ) {
    this.wrappers.push(this.openWrapper(anchor));
  }

  getAnchor(): HTMLElement {
    return this.anchor;
  }

  getHead(): HTMLElement {
    return this.headCursor.getPlace();
  }

  isForwardDirection(): boolean {
    return this.isAfterAnchor(this.getHead());
  }

  /**
   * Move the head one LINE_SIBLING forward. Grows the forward side of
   * the wrapper when head is at or after the anchor; shrinks the
   * backward side when head is before the anchor.
   */
  extendNext(): void {
    const before = this.headCursor.getPlace();
    const wasBeforeAnchor = this.isBeforeAnchor(before);
    this.headCursor.ops.moveNext(true);
    const next = this.headCursor.getPlace();
    if (next === before) return;
    if (wasBeforeAnchor) {
      this.shrinkFront(next);
    } else {
      this.growBack(next);
    }
  }

  /**
   * Move the head one LINE_SIBLING backward. Grows the backward side of
   * the wrapper when head is at or before the anchor; shrinks the
   * forward side when head is after the anchor.
   */
  extendPrevious(): void {
    const before = this.headCursor.getPlace();
    const wasAfterAnchor = this.isAfterAnchor(before);
    this.headCursor.ops.movePrevious(true);
    const prev = this.headCursor.getPlace();
    if (prev === before) return;
    if (wasAfterAnchor) {
      this.shrinkBack(prev);
    } else {
      this.growFront(prev);
    }
  }

  /**
   * (front) A|------>> (back)
   *
   * `next` is assumed to be what the cursor has done a moveNext to.
   */
  private growBack(next: HTMLElement): void {
    const wrapper = this.wrappers[this.wrappers.length - 1];
    if (wrapper.parentNode === next.parentNode) {
      // Pull in SEPARATOR eg just before an em-tag...
      this.appendThrough(wrapper, getSeparatorAfter(next) ?? next);
    } else {
      // Pull in any SEPARATOR eg just after an em-tag...
      this.wrappers.push(this.openWrapper(next, getSeparatorBefore(next) ?? next));
    }
  }

  /**
   * (front) <<-------|A (back)
   *
   * `prev` is assumed to be what the cursor has done a movePrevious to.
   */
  private growFront(prev: HTMLElement): void {
    const wrapper = this.wrappers[0];
    if (wrapper.parentNode === prev.parentNode) {
      let node: Node | null = wrapper.previousSibling;
      while (node && node !== prev) {
        const preceding: Node | null = node.previousSibling;
        wrapper.insertBefore(node, wrapper.firstChild);
        node = preceding;
      }
      if (node === prev) {
        // The SEPARATOR before `prev` stays outside: it divides the selection
        // from what precedes it.
        wrapper.insertBefore(prev, wrapper.firstChild);
      }
    } else {
      this.wrappers.unshift(this.openWrapper(prev));
    }
  }

  /**
   * (front) A|--------<< (back)
   */
  private shrinkBack(prev: HTMLElement): void {
    const back = this.wrappers[this.wrappers.length - 1];
    if (!back) return;
    if (back.contains(prev)) {
      while (back.lastChild && back.lastChild !== prev) {
        back.after(back.lastChild);
      }
    } else {
      this.unwrap(back);
      this.wrappers.pop();
    }
  }

  /**
   * (front) >>---------|A (back)
   */
  private shrinkFront(next: HTMLElement): void {
    const front = this.wrappers[0];
    if (!front) return;
    if (front.contains(next)) {
      while (front.firstChild && front.firstChild !== next) {
        front.before(front.firstChild);
      }
    } else {
      this.unwrap(front);
      this.wrappers.shift();
    }
  }

  /** Wrap `el`, from `first` through any SEPARATOR after it. */
  private openWrapper(el: HTMLElement, first: Node = el): HTMLElement {
    const wrapper = el.ownerDocument.createElement('span');
    wrapper.className = JSED_SELECTION_CLASS;
    (first as ChildNode).before(wrapper);
    this.appendThrough(wrapper, getSeparatorAfter(el) ?? el);
    return wrapper;
  }

  /**
   * Move the siblings after `wrapper`, up to and including `last`, into it.
   * The run moves whole so that DELETE_MARKERs keep their order.
   */
  private appendThrough(wrapper: HTMLElement, last: Node): void {
    let node = wrapper.nextSibling;
    while (node) {
      const following = node === last ? null : node.nextSibling;
      wrapper.appendChild(node);
      node = following;
    }
  }

  private unwrap(wrapper: HTMLElement): void {
    wrapper.replaceWith(...Array.from(wrapper.childNodes));
  }

  private isAfterAnchor(el: HTMLElement): boolean {
    if (el === this.anchor) return false;
    return !!(this.anchor.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
  }

  private isBeforeAnchor(el: HTMLElement): boolean {
    if (el === this.anchor) return false;
    return !!(this.anchor.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING);
  }

  /**
   * Whichever of anchor/head is later in document order. When the
   * selection hasn't been extended, both are the same element.
   */
  getBack(): HTMLElement {
    return this.isAfterAnchor(this.getHead()) ? this.getHead() : this.anchor;
  }

  /**
   * Whichever of anchor/head is earlier in document order. When the
   * selection hasn't been extended, both are the same element.
   */
  getFront(): HTMLElement {
    return this.isBeforeAnchor(this.getHead()) ? this.getHead() : this.anchor;
  }

  getFrontWrapper(): HTMLElement {
    return this.isBeforeAnchor(this.getHead())
      ? this.getHead().parentElement!
      : this.anchor.parentElement!;
  }

  /** The SEPARATOR that text put before the front needs a copy of once the SELECTION is deleted. */
  getTrailingSeparator(): Text | null {
    // The back wrapper can hold the SEPARATOR that follows the selection.
    const back = this.getBack();
    // Not when the selection ends outside the front's element: the SEPARATOR there survives.
    const frontParent = this.getFrontWrapper().parentElement!;
    const backParent = back.parentElement!.parentElement!;
    const endsOutside = backParent !== frontParent && backParent.contains(frontParent);
    return endsOutside ? null : getSeparatorAfter(back);
  }

  /**
   * Unwrap every SELECTION_WRAPPER in place, leaving TOKEN's and
   * spacing text nodes untouched.
   *
   * collapse = collapse the selection range, no effect on the selected elements
   */
  collapse(): void {
    for (const wrapper of this.wrappers) this.unwrap(wrapper);
    this.wrappers = [];
  }

  /**
   * True when every selected element is an ANCHOR, ie nothing authored.
   */
  containsOnlyAnchors(): boolean {
    return this.wrappers.every(isAnchorOnlyWrapper);
  }

  /** The selected LINE_SIBLINGs in document order. */
  getLineSiblings(): HTMLElement[] {
    return this.wrappers.flatMap((wrapper) =>
      (Array.from(wrapper.children) as HTMLElement[]).filter(isLineSibling)
    );
  }

  /** The SELECTION_WRAPPERs in document order. */
  getWrappers(): readonly HTMLElement[] {
    return this.wrappers;
  }

  /** Returns a function that puts the wrappers back after a removal of them is reverted. */
  hold(): () => void {
    const wrappers = [...this.wrappers];
    const contents = wrappers.map((wrapper) => Array.from(wrapper.childNodes));
    return () => {
      wrappers.forEach((wrapper, i) => {
        contents[i][0].before(wrapper);
        wrapper.append(...contents[i]);
      });
      this.wrappers = wrappers;
    };
  }

  /**
   * Cancels selection but the wrappers stay in the DOM and are returned.
   */
  convert() {
    const wrappers = this.wrappers;
    this.wrappers = [];
    return wrappers;
  }
}
