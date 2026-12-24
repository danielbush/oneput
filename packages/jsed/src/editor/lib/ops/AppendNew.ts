import type { EditorState } from '../EditorState.js';
import * as insert from '../../../lib/ops/focusable/insert.js';
import { getInitialFocusTarget } from '../../../lib/ops/focusable/find.js';
import { normalize } from '../../../lib/ops/normalize.js';
import type { NormalizationReplay } from '../../../lib/ops/NormalizationChanges.js';
import type { ElementSpec } from '../../../lib/core/dom-rules.js';
import type { UndoRecord } from '../../../undo/index.js';

/**
 * Editor-level FOCUS operation: append a new FOCUSABLE inside the focused one.
 *
 * Mirrors the CURSOR's `DeleteAtCursor` pattern — `run` performs the mutation,
 * emits the element change, moves FOCUS, and returns a {@link UndoRecord} that
 * replays the tripartite low-level op ({@link insert.appendNew} /
 * {@link insert.undoAppendElement} / {@link insert.redoAppendElement}).
 */
export class AppendNew implements UndoRecord {
  readonly scope = 'focus';

  static run(state: EditorState, spec: ElementSpec): AppendNew | undefined {
    if (state.isEditing()) return;
    const focus = state.nav.getFocus();
    if (!focus) return;

    const op = insert.appendNew(focus, spec);
    if (!op) return;

    const focusTarget = getInitialFocusTarget(op.element);
    state.eventsEmitter.emitElementChange({
      type: 'focusable-inserted',
      element: op.element
    });
    state.nav.FOCUS(focusTarget);

    const changes = normalize(op.parent);
    return new AppendNew(op, { undo: focus, redo: focusTarget }, changes);
  }

  constructor(
    private readonly op: insert.AppendElement,
    private readonly focusTarget: { undo: HTMLElement; redo: HTMLElement },
    private readonly changes: NormalizationReplay
  ) {}

  undo(state: EditorState) {
    this.changes.undo();
    insert.undoAppendElement(this.op);
    state.nav.FOCUS(this.focusTarget.undo);
  }

  redo(state: EditorState) {
    insert.redoAppendElement(this.op);
    this.changes.redo();
    state.nav.FOCUS(this.focusTarget.redo);
  }
}
