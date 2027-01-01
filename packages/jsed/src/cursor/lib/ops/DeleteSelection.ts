import { findHighestEmpty } from '../../../lib/ops/focusable/remove.js';
import { getNextLineSibling, getPreviousLineSibling } from '../../../lib/core/line.js';
import type { EditorState } from '../../../editor/index.js';
import {
  redoRemoveWrappers,
  removeWrappers,
  revertRemoveWrappers,
  undoRemoveWrappers,
  type RemoveWrappers
} from '../../../lib/ops/selection.js';
import { removedTokenNodes } from '../../../lib/ops/token.js';
import type { UndoRecord } from '../../../undo/UndoRecorder.js';
import type { CursorSelection } from '../CursorSelection.js';
import type { CursorState } from '../CursorState.js';

/** Deepest first/last descendant: walking from it steps past `el`, not into it. */
function edge(el: Node, side: 'firstChild' | 'lastChild'): Node {
  let node = el;
  while (node[side]) node = node[side]!;
  return node;
}

/**
 * Only ANCHORs selected and deleting would remove no container that leaves a seat behind,
 * so the delete would change nothing.
 */
function isNoopAnchorSelection(selection: CursorSelection, root: HTMLElement) {
  if (!selection.containsOnlyAnchors()) return false;
  const wrappers = selection.getWrappers();
  const parents = wrappers.map((w) => w.parentElement);
  return !wrappers.some((wrapper) => {
    const parent = wrapper.parentElement;
    const highest = parent && findHighestEmpty(parent, root, wrapper);
    return (
      highest &&
      (getPreviousLineSibling(edge(highest, 'firstChild'), root) ||
        getNextLineSibling(edge(highest, 'lastChild'), root) ||
        parents.some((other) => other && !highest.contains(other)))
    );
  });
}

export class DeleteSelection implements UndoRecord {
  readonly mode = 'cursor';

  static run(state: CursorState) {
    const selection = state.selection;
    if (!selection) return;
    if (isNoopAnchorSelection(selection, state.document.root)) {
      // Nothing to delete and no container can go: leave the DOM and history alone.
      state.cancelSelection();
      return;
    }
    return DeleteSelection.force(selection, state);
  }

  /**
   * Deletes the selection without the no-op check, for callers that replace it with
   * other content and so need the wrappers removed either way.
   */
  static force(selection: CursorSelection, state: CursorState) {
    const seatBefore = state.getPlace();
    const isForward = selection.isForwardDirection();
    const wrappers = state.convertSelection();
    const result = removeWrappers(wrappers, state.document.root);
    // Seat beyond the deletion, else back the other way, else what is left inside the container.
    const marker = isForward ? result.lastMarker : result.firstMarker;
    if (marker) {
      const next = () => state.ops.getNextFrom(marker);
      const previous = () => state.ops.getPreviousFrom(marker);
      const seat = isForward ? (next() ?? previous()) : (previous() ?? next());
      if (seat) {
        state.place(seat);
      }
    }
    return new DeleteSelection(
      {
        undo: seatBefore,
        redo: state.getPlace()
      },
      result
    );
  }

  constructor(
    public cursorTarget: {
      undo: HTMLElement;
      redo: HTMLElement;
    },
    public removedWrappers: RemoveWrappers
  ) {}

  /** Take back a delete that will not be recorded in history. The caller reseats the CURSOR. */
  revert() {
    revertRemoveWrappers(this.removedWrappers);
  }

  undo(state: EditorState) {
    undoRemoveWrappers(this.removedWrappers);
    state.seat(this.cursorTarget.undo);
  }

  redo(state: EditorState) {
    redoRemoveWrappers(this.removedWrappers);
    state.seat(this.cursorTarget.redo);
  }

  tokens(): readonly HTMLElement[] {
    return [
      this.cursorTarget.undo,
      this.cursorTarget.redo,
      ...this.removedWrappers.removedTokens.flatMap(removedTokenNodes)
    ];
  }
}
