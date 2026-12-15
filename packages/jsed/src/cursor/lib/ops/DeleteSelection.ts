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

  undo(state: EditorState) {
    undoRemoveWrappers(this.removedWrappers);
    seat(state, this.cursorTarget.undo);
  }

  redo(state: EditorState) {
    redoRemoveWrappers(this.removedWrappers);
    seat(state, this.cursorTarget.redo);
  }
}

/** Seat the CURSOR, or in view mode repair FOCUS if the change removed it. */
export function seat(state: EditorState, target: HTMLElement) {
  if (state.cursor) state.cursor.place(target);
  else state.nav.repairFocus(target);
}
