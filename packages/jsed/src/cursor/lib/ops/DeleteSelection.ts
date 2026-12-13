import type { EditorState } from '../../../editor/index.js';
import {
  redoRemoveWrappers,
  removeWrappers,
  undoRemoveWrappers,
  type RemoveWrappers
} from '../../../lib/ops/selection.js';
import type { UndoRecord } from '../../../undo/UndoRecorder.js';
import type { CursorSelection } from '../CursorSelection.js';
import type { CursorState } from '../CursorState.js';

export class DeleteSelection implements UndoRecord {
  static run(selection: CursorSelection, state: CursorState) {
    const seatBefore = state.getPlace();
    const isForward = selection.isForwardDirection();
    const wrappers = state.convertSelection();
    const result = removeWrappers(wrappers, state.document.root);
    if (isForward && result.lastMarker) {
      const seat = state.ops.getNextFrom(result.lastMarker);
      if (seat) {
        state.place(seat);
      }
    } else if (!isForward && result.firstMarker) {
      const seat = state.ops.getPreviousFrom(result.firstMarker);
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

  undo(state: EditorState) {
    undoRemoveWrappers(this.removedWrappers);
    state.cursor?.place(this.cursorTarget.undo);
  }

  redo(state: EditorState) {
    redoRemoveWrappers(this.removedWrappers);
    state.cursor?.place(this.cursorTarget.redo);
  }
}
