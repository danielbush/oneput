import type { EditorState } from '../EditorState.js';
import * as remove from '../../../lib/ops/focusable/remove.js';
import { canDelete } from '../../../lib/core/dom-rules.js';
import { normalize } from '../../../lib/ops/normalize.js';
import type { NormalizationReplay } from '../../../lib/ops/NormalizationChanges.js';
import type { UndoRecord } from '../../../undo/index.js';

/**
 * Delete the focused FOCUSABLE and replay its parent's normalization changes
 * to preserve CURSOR seats used by other history records.
 */
export class Delete implements UndoRecord {
  readonly scope = 'focus';

  static run(state: EditorState): Delete | undefined {
    if (state.isEditing()) return;
    const focus = state.nav.getFocus();
    if (!focus || !canDelete(focus, state.document)) return;

    const parent = focus.parentElement;
    if (!parent) return;

    const op = remove.deleteElement(focus);
    state.eventsEmitter.emitElementChange({
      type: 'focusable-removed',
      element: focus,
      parent
    });

    const changes = normalize(parent);
    state.nav.repairFocus(op.marker);
    return new Delete(op, focus, changes);
  }

  constructor(
    private readonly op: remove.DeleteElement,
    private readonly undoFocusTarget: HTMLElement,
    private readonly changes: NormalizationReplay
  ) {}

  undo(state: EditorState) {
    this.changes.undo();
    remove.undoDeleteElement(this.op);
    state.nav.FOCUS(this.undoFocusTarget);
  }

  redo(state: EditorState) {
    remove.redoDeleteElement(this.op);
    this.changes.redo();
    state.nav.repairFocus(this.op.marker);
  }
}
