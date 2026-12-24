import { getFirstLineSibling, getLine } from '../../../lib/core/line.js';
import type { EditorState } from '../../../editor/index.js';
import { normalize } from '../../../lib/ops/normalize.js';
import type { NormalizationReplay } from '../../../lib/ops/NormalizationChanges.js';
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
 * In view mode, repair FOCUS if undo removes its target.
 */
export class SplitAtToken implements UndoRecord {
  readonly scope = 'cursor';

  static run(state: CursorState) {
    const child = state.getPlace();
    const line = getLine(child); // GOTCHA - always pre-calculate this, don't use in isCeiling below.
    const splitBefore = state.isInsertingBefore() || state.isPrepend();
    // Cursor decorations are transient and cannot serve as replay positions.
    state.clearInsertState();

    const recSplit = splitBefore ? recSplitBeforeChild : recSplitAfterChild;
    const result: SplitResult = recSplit(child, (el) => el === line, state.uniqueAttributes);

    const { parent, peer } = result.bottomSplit;
    const changes = splitBefore ? normalize(parent, peer) : normalize(peer);
    state.eventsEmitter.emitElementChange({
      type: 'focusable-inserted',
      element: result.topSplit.peer,
      splitFrom: result.topSplit.parent
    });

    // Try to place the cursor on peer.
    const sib = getFirstLineSibling(result.topSplit.peer);
    if (sib) {
      state.place(sib);
    }

    return new SplitAtToken(result, child, sib, changes);
  }

  constructor(
    private readonly result: SplitResult,
    private readonly undoTarget: HTMLElement,
    /** First seat in the new peer, so replay can restore both sides of the split. */
    private readonly peerSeat: HTMLElement | null,
    private readonly changes: NormalizationReplay
  ) {}

  undo(state: EditorState) {
    this.changes.undo();
    undoRecSplit(this.result);
    if (state.cursor) {
      state.cursor.place(this.undoTarget);
    } else {
      state.nav.repairFocus(this.result.topSplit.parent);
    }
  }

  redo(state: EditorState) {
    redoRecSplit(this.result);
    this.changes.redo();
    const sib = getFirstLineSibling(this.result.topSplit.peer);
    state.cursor?.place(sib ?? this.undoTarget);
  }

  tokens(): readonly HTMLElement[] {
    return this.peerSeat ? [this.undoTarget, this.peerSeat] : [this.undoTarget];
  }
}
