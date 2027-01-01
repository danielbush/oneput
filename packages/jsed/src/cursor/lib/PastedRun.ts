import { sanitiseDocumentNodes } from '@oneput/safe-html';
import { conformInlinePaste } from '../../lib/core/dom-rules.js';
import { isLineSibling, isOpaque } from '../../lib/core/taxonomy.js';
import { cloneElement } from '../../lib/ops/focusable/paste.js';
import {
  createElementDeleteMarker,
  releaseRoot,
  retainRoot
} from '../../lib/ops/focusable/retention.js';
import { tokenizeDetached } from '../../lib/ops/tokenize.js';
import type { CursorState } from './CursorState.js';

/** A contiguous run of pasted nodes, which history can take out of the document and put back. */
export class PastedRun {
  /**
   * A detached, tokenized copy of `content` that is legal inside `parent`, or undefined when the
   * paste is refused. The document is not touched.
   */
  static prepare(
    state: CursorState,
    content: HTMLElement,
    parent: Element
  ): HTMLElement | undefined {
    const holder = cloneElement(content, state.uniqueAttributes);
    if (!sanitiseDocumentNodes(holder) || !conformInlinePaste(holder, parent)) return;
    tokenizeDetached(holder, state.splitter);
    return holder;
  }

  private marker: HTMLElement;

  constructor(
    private first: Node,
    private last: Node,
    /** Keeps the run while undone (DOM_RETENTION). */
    private holder: HTMLElement
  ) {
    this.marker = createElementDeleteMarker(holder.ownerDocument);
  }

  retain(): void {
    this.first.parentNode!.insertBefore(this.marker, this.first);
    // Moved as a range, so that what later records retained inside the run goes with it.
    let node: ChildNode | null = this.first as ChildNode;
    while (node) {
      const next: ChildNode | null = node === this.last ? null : node.nextSibling;
      this.holder.append(node);
      node = next;
    }
    retainRoot(this.holder);
  }

  restore(): void {
    this.marker.before(...this.holder.childNodes);
    this.marker.remove();
    releaseRoot(this.holder);
  }
}

/** The LINE_SIBLINGs in `nodes` and inside them, in document order. */
export function lineSiblingsIn(nodes: readonly Node[]): HTMLElement[] {
  return nodes.flatMap((node) => {
    if (isLineSibling(node)) return [node as HTMLElement];
    if (!(node instanceof Element) || isOpaque(node)) return [];
    return lineSiblingsIn(Array.from(node.childNodes));
  });
}
