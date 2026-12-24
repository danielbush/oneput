import type { EditorState } from '../EditorState.js';
import * as insert from '../../../lib/ops/focusable/insert.js';
import { normalize } from '../../../lib/ops/normalize.js';
import type { NormalizationReplay } from '../../../lib/ops/NormalizationChanges.js';
import type { UndoRecord } from '../../../undo/index.js';

/**
 * Editor-level operation: append an existing element inside a parent.
 *
 * It keeps the current FOCUS: the caller decides whether to move FOCUS to the
 * new element (for example, a protocol recipe with a `focus-role` step). Undo
 * moves FOCUS back only when FOCUS was inside the removed element.
 *
 * `parent` defaults to the current FOCUS. Pass an explicit parent when the
 * append host is not FOCUSABLE (e.g. `data-jsed-focus="off"`).
 */
export class AppendElement implements UndoRecord {
  readonly scope = 'focus';

  static run(
    state: EditorState,
    element: HTMLElement,
    parent?: HTMLElement
  ): AppendElement | undefined {
    if (state.isEditing()) return;
    const focus = state.nav.getFocus();
    const appendParent = parent ?? focus;
    if (!appendParent) return;

    const op = insert.appendElement(element, appendParent);
    state.eventsEmitter.emitElementChange({
      type: 'focusable-inserted',
      element: op.element
    });

    const changes = normalize(op.parent);
    return new AppendElement(op, focus ?? undefined, changes);
  }

  constructor(
    private readonly op: insert.AppendElement,
    private readonly priorFocus: HTMLElement | undefined,
    private readonly changes: NormalizationReplay
  ) {}

  undo(state: EditorState) {
    this.changes.undo();
    insert.undoAppendElement(this.op);
    state.nav.repairFocus(this.priorFocus ?? this.op.marker);
  }

  redo(_state: EditorState) {
    insert.redoAppendElement(this.op);
    this.changes.redo();
  }
}
