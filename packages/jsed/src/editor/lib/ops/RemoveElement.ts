import type { EditorState } from '../EditorState.js';
import * as remove from '../../../lib/ops/focusable/remove.js';
import { getInitialFocusTarget } from '../../../lib/ops/focusable/find.js';
import { normalize } from '../../../lib/ops/normalize.js';
import {
  emptyNormalization,
  type NormalizationReplay
} from '../../../lib/ops/NormalizationChanges.js';
import type { UndoRecord } from '../../../undo/index.js';

/**
 * Editor-level operation: remove an existing element (undoable).
 *
 * Used when protocol recipes clean up empty hosts (e.g. nested task-list after
 * promote). Undo restores the element at its prior parent/index.
 */
export class RemoveElement implements UndoRecord {
  readonly scope = 'focus';

  static run(state: EditorState, element: HTMLElement): RemoveElement | undefined {
    if (state.isEditing()) return;
    if (!element.parentElement) return;

    const focus = state.nav.getFocus();
    const op = remove.removeElement(element);
    if (!op) return;

    const undoFocus =
      focus && !element.contains(focus) && focus.isConnected ? focus : op.fromParent;
    if (focus && element.contains(focus)) {
      state.nav.FOCUS(getInitialFocusTarget(op.fromParent));
    }

    state.eventsEmitter.emitElementChange({
      type: 'focusable-removed',
      element: op.element,
      parent: op.fromParent
    });

    const focusTarget = {
      undo: undoFocus,
      redo: state.nav.getFocus() ?? op.fromParent
    };
    const changes = op.fromParent.isConnected ? normalize(op.fromParent) : emptyNormalization;
    return new RemoveElement(op, focusTarget, changes);
  }

  constructor(
    private readonly op: remove.RemoveElement,
    private readonly focusTarget: { undo: HTMLElement; redo: HTMLElement },
    private readonly changes: NormalizationReplay
  ) {}

  undo(state: EditorState) {
    this.changes.undo();
    remove.undoRemoveElement(this.op);
    state.nav.FOCUS(this.focusTarget.undo);
  }

  redo(state: EditorState) {
    remove.redoRemoveElement(this.op);
    this.changes.redo();
    const redoFocus = this.focusTarget.redo.isConnected
      ? this.focusTarget.redo
      : this.op.fromParent;
    state.nav.FOCUS(redoFocus);
  }
}
