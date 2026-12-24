import type { EditorState } from '../EditorState.js';
import * as insert from '../../../lib/ops/focusable/insert.js';
import { getInitialFocusTarget } from '../../../lib/ops/focusable/find.js';
import { normalize } from '../../../lib/ops/normalize.js';
import {
  emptyNormalization,
  type NormalizationReplay
} from '../../../lib/ops/NormalizationChanges.js';
import type { ElementSpec } from '../../../lib/core/dom-rules.js';
import type { UndoRecord } from '../../../undo/index.js';

/**
 * Editor-level FOCUS operation: insert a new FOCUSABLE before the focused one.
 *
 * Mirrors the CURSOR's `DeleteAtCursor` pattern — `run` performs the mutation,
 * emits the element change, moves FOCUS, and returns a {@link UndoRecord} that
 * replays the tripartite low-level op ({@link insert.insertNewBefore} /
 * {@link insert.undoInsertElementBefore} / {@link insert.redoInsertElementBefore}).
 */
export class InsertBefore implements UndoRecord {
  readonly scope = 'focus';

  static run(state: EditorState, spec: ElementSpec): InsertBefore | undefined {
    if (state.isEditing()) return;
    const focus = state.nav.getFocus();
    if (!focus || focus === state.document.root) return;

    const op = insert.insertNewBefore(spec, focus);
    if (!op) return;

    const focusTarget = getInitialFocusTarget(op.element);
    state.eventsEmitter.emitElementChange({
      type: 'focusable-inserted',
      element: op.element
    });
    state.nav.FOCUS(focusTarget);

    const parent = op.target.parentElement;
    const changes = parent ? normalize(parent) : emptyNormalization;
    return new InsertBefore(op, { undo: focus, redo: focusTarget }, changes);
  }

  constructor(
    private readonly op: insert.InsertElementBefore,
    private readonly focusTarget: { undo: HTMLElement; redo: HTMLElement },
    private readonly changes: NormalizationReplay
  ) {}

  undo(state: EditorState) {
    this.changes.undo();
    insert.undoInsertElementBefore(this.op);
    state.nav.FOCUS(this.focusTarget.undo);
  }

  redo(state: EditorState) {
    insert.redoInsertElementBefore(this.op);
    this.changes.redo();
    state.nav.FOCUS(this.focusTarget.redo);
  }
}
