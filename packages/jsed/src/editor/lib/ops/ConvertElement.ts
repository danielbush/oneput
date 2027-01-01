import type { EditorState } from '../EditorState.js';
import {
  convertElement,
  redoConvertElement,
  undoConvertElement,
  type ConvertElement as ConvertOperation
} from '../../../lib/ops/focusable/convert.js';
import { getConversionCandidates } from '../../../lib/core/dom-rules.js';
import { normalize } from '../../../lib/ops/normalize.js';
import type { NormalizationReplay } from '../../../lib/ops/NormalizationChanges.js';
import type { UndoRecord } from '../../../undo/index.js';

/**
 * Editor-level operation: change the focused FOCUSABLE's tag (undoable).
 *
 * Undo restores the original element, so references to it stay valid.
 */
export class ConvertElement implements UndoRecord {
  readonly mode = 'focus';

  static run(state: EditorState, tagName: string): ConvertElement | undefined {
    if (state.isEditing()) return;
    const focus = state.nav.getFocus();
    if (!focus || focus === state.document.root || !state.document.root.contains(focus)) return;
    // Candidates exclude the current tag and tags that would be invalid HTML here.
    const candidates = getConversionCandidates(focus);
    if (!candidates.includes(tagName.toLowerCase())) return;

    const operation = convertElement(focus, tagName);
    if (!operation) return;
    const parent = operation.newElement.parentElement;
    const changes = parent
      ? normalize(parent, operation.newElement)
      : normalize(operation.newElement);
    state.nav.FOCUS(operation.newElement);
    state.eventsEmitter.emitElementChange({
      type: 'focusable-patched',
      element: operation.newElement
    });
    return new ConvertElement(operation, changes);
  }

  constructor(
    private readonly operation: ConvertOperation,
    private readonly changes: NormalizationReplay
  ) {}

  undo(state: EditorState): void {
    this.changes.undo();
    undoConvertElement(this.operation);
    state.nav.FOCUS(this.operation.element);
  }

  redo(state: EditorState): void {
    redoConvertElement(this.operation);
    this.changes.redo();
    state.nav.FOCUS(this.operation.newElement);
  }
}
