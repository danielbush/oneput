import { sanitiseDocumentNodes } from '@oneput/safe-html';
import type { EditorState } from '../../../editor/index.js';
import { conformInlinePaste } from '../../../lib/core/dom-rules.js';
import { getNextNodeSibling, getPreviousNodeSibling } from '../../../lib/core/sibling.js';
import {
  isAnchor,
  isLineSibling,
  isOpaque,
  isSelectionWrapper,
  isToken,
  JSED_TOKEN_CLASS
} from '../../../lib/core/taxonomy.js';
import { cloneElement } from '../../../lib/ops/focusable/paste.js';
import {
  createElementDeleteMarker,
  releaseRoot,
  retainRoot
} from '../../../lib/ops/focusable/retention.js';
import { normalize } from '../../../lib/ops/normalize.js';
import type { NormalizationReplay } from '../../../lib/ops/NormalizationChanges.js';
import { getSeparatorAfter, getSeparatorBefore } from '../../../lib/ops/space.js';
import { tokenizeDetached } from '../../../lib/ops/tokenize.js';
import type { UndoRecord } from '../../../undo/index.js';
import type { CursorState } from '../CursorState.js';

/**
 * Paste a copy of an inline run before or after the CURSOR, and put the CURSOR on its last
 * LINE_SIBLING. An ANCHOR seat gets no SEPARATORs, as when typing on it. A refused paste leaves the
 * document as it was.
 */
export class PasteAtCursor implements UndoRecord {
  readonly mode = 'cursor';

  static run(
    state: CursorState,
    content: HTMLElement,
    position: 'before' | 'after'
  ): PasteAtCursor | undefined {
    const seat = state.getPlace();
    // A SELECTION_WRAPPER is gone by the time the run goes in.
    const parent = isSelectionWrapper(seat.parentElement)
      ? seat.parentElement!.parentElement!
      : seat.parentElement!;
    const holder = cloneElement(content, state.uniqueAttributes);
    if (!sanitiseDocumentNodes(holder) || !conformInlinePaste(holder, parent)) return;
    tokenizeDetached(holder, state.splitter);
    const hadSelection = state.cancelSelection();

    const pasted = Array.from(holder.childNodes);
    const tokens = Array.from(holder.querySelectorAll<HTMLElement>(`.${JSED_TOKEN_CLASS}`));
    const run = [...pasted];
    // TOKENs outside the run that a new SEPARATOR now spaces.
    const neighbours: Node[] = [];
    const separator = () => seat.ownerDocument.createTextNode(' ');
    // Same spacing as InsertTextBefore and InsertTextAfter.
    if (!isAnchor(seat)) {
      if (position === 'before') {
        const previous = getPreviousNodeSibling(seat);
        if (previous && !getSeparatorBefore(seat)) {
          run.unshift(separator());
          neighbours.push(previous);
        }
        run.push(separator());
      } else {
        const next = getNextNodeSibling(seat);
        if (next && !getSeparatorAfter(seat)) {
          run.push(separator());
          neighbours.push(next);
        }
        run.unshift(separator());
      }
    }
    seat[position](...run);
    // Normalizing can move the run into IMPLICIT_LINEs; undoing it brings the run back together.
    const changes = normalize(parent);

    const siblings = lineSiblingsIn(pasted);
    const target = siblings[siblings.length - 1];
    // Display depends on where the run lands, eg an OPAQUE that is no longer inline there.
    if (!target) {
      changes.revert();
      for (const node of run) (node as ChildNode).remove();
      // The input still shows what the cancelled SELECTION left.
      if (hadSelection) state.reload();
      return;
    }
    state.place(target);
    return new PasteAtCursor(
      { undo: seat, redo: target },
      run[0],
      run[run.length - 1],
      holder,
      createElementDeleteMarker(seat.ownerDocument),
      changes,
      [seat, ...tokens, ...neighbours.filter((node): node is HTMLElement => isToken(node))]
    );
  }

  constructor(
    private cursorTarget: { undo: HTMLElement; redo: HTMLElement },
    private first: Node,
    private last: Node,
    /** Keeps the run while undone (DOM_RETENTION). */
    private holder: HTMLElement,
    private marker: HTMLElement,
    private changes: NormalizationReplay,
    private replayTokens: readonly HTMLElement[]
  ) {}

  undo(state: EditorState): void {
    this.changes.undo();
    this.first.parentNode!.insertBefore(this.marker, this.first);
    // Moved as a range, so that what later records retained inside the run goes with it.
    let node: ChildNode | null = this.first as ChildNode;
    while (node) {
      const next: ChildNode | null = node === this.last ? null : node.nextSibling;
      this.holder.append(node);
      node = next;
    }
    retainRoot(this.holder);
    state.seat(this.cursorTarget.undo);
  }

  redo(state: EditorState): void {
    this.marker.before(...this.holder.childNodes);
    this.marker.remove();
    releaseRoot(this.holder);
    this.changes.redo();
    state.seat(this.cursorTarget.redo);
  }

  tokens(): readonly HTMLElement[] {
    return this.replayTokens;
  }
}

/** The LINE_SIBLINGs in `nodes` and inside them, in document order. */
function lineSiblingsIn(nodes: readonly Node[]): HTMLElement[] {
  return nodes.flatMap((node) => {
    if (isLineSibling(node)) return [node as HTMLElement];
    if (!(node instanceof Element) || isOpaque(node)) return [];
    return lineSiblingsIn(Array.from(node.childNodes));
  });
}
