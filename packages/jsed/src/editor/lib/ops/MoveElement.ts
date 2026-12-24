import type { EditorState } from '../EditorState.js';
import * as move from '../../../lib/ops/focusable/move.js';
import { normalize } from '../../../lib/ops/normalize.js';
import {
  emptyNormalization,
  type NormalizationReplay
} from '../../../lib/ops/NormalizationChanges.js';
import type { UndoRecord } from '../../../undo/index.js';

/**
 * Editor-level operation: move an existing element to a new location.
 *
 * Undo restores the prior parent/index and repairs FOCUS if the normalization
 * journal removes the focused node. Protocol recipes use this operation for
 * reorder, promote, and demote.
 */
export class MoveElement implements UndoRecord {
  readonly scope = 'focus';

  static run(
    state: EditorState,
    element: HTMLElement,
    placement: move.MovePlacement
  ): MoveElement | undefined {
    if (state.isEditing()) return;

    const op = move.moveElement(element, placement);
    if (!op) return;

    state.eventsEmitter.emitElementChange({
      type: 'focusable-inserted',
      element: op.element
    });

    const containers: HTMLElement[] = [];
    if (op.fromParent.isConnected) containers.push(op.fromParent);
    const destParent = placement.type === 'append' ? placement.parent : placement.ref.parentElement;
    if (destParent?.isConnected && destParent !== op.fromParent) {
      containers.push(destParent);
    }
    const [parent, ...otherParents] = containers;
    const changes = parent ? normalize(parent, ...otherParents) : emptyNormalization;
    return new MoveElement(op, changes);
  }

  constructor(
    private readonly op: move.MoveElement,
    private readonly changes: NormalizationReplay
  ) {}

  undo(state: EditorState) {
    this.changes.undo();
    move.undoMoveElement(this.op);
    state.nav.repairFocus(this.op.element);
  }

  redo(_state: EditorState) {
    move.redoMoveElement(this.op);
    this.changes.redo();
  }
}
