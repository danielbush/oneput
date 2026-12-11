import { getFirstLineSibling, getLine } from '../../../lib/core/line.js';
import type { EditorState } from '../../../editor/index.js';
import { normalize } from '../../../lib/ops/normalize.js';
import { NormalizationChanges } from '../../../lib/ops/NormalizationChanges.js';
import {
  recSplitAfterChild,
  recSplitBeforeChild,
  redoRecSplit,
  undoRecSplit,
  type RecursiveSplitAfterAction,
  type RecursiveSplitBeforeAction
} from '../../../lib/ops/focusable/split.js';
import type { UndoRecord } from '../../../undo/index.js';
import type { CursorState } from '../CursorState.js';

type SplitResult = RecursiveSplitBeforeAction | RecursiveSplitAfterAction;

/**
 * Perform SPLIT_BY_TOKEN according to CURSOR_STATE and place the CURSOR on the
 * new peer. Replay the normalization changes with the split to preserve CURSOR seats.
 */
export class SplitAtToken implements UndoRecord {
  static run(state: CursorState) {
    const child = state.getPlace();
    const line = getLine(child); // GOTCHA - always pre-calculate this, don't use in isCeiling below.
    const splitBefore = state.isInsertingBefore() || state.isPrepend();
    // Cursor decorations are transient and cannot serve as replay positions.
    state.clearInsertState();

    const result: SplitResult = splitBefore
      ? recSplitBeforeChild(child, (el) => el === line)
      : recSplitAfterChild(child, (el) => el === line);

    const changes = new NormalizationChanges();
    if (splitBefore) {
      normalize(result.bottomSplit.parent, changes.place);
    }
    normalize(result.bottomSplit.peer, changes.place);
    state.eventsEmitter.emitElementChange({
      type: 'focusable-inserted',
      element: result.topSplit.peer
    });

    // Try to place the cursor on peer.
    const sib = getFirstLineSibling(result.topSplit.peer);
    if (sib) {
      state.place(sib);
    }

    return new SplitAtToken(result, child, changes);
  }

  constructor(
    private readonly result: SplitResult,
    private readonly undoTarget: HTMLElement,
    private readonly changes: NormalizationChanges
  ) {}

  undo(state: EditorState) {
    this.changes.undo();
    undoRecSplit(this.result);
    state.cursor?.place(this.undoTarget);
  }

  redo(state: EditorState) {
    redoRecSplit(this.result);
    this.changes.redo();
    const sib = getFirstLineSibling(this.result.topSplit.peer);
    state.cursor?.place(sib ?? this.undoTarget);
  }
}
