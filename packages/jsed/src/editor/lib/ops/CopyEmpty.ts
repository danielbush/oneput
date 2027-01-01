import type { EditorState } from '../EditorState.js';
import * as paste from '../../../lib/ops/focusable/paste.js';
import {
  createElementDeleteMarker,
  retainElementPosition,
  restoreRetainedElement
} from '../../../lib/ops/focusable/retention.js';
import { normalize } from '../../../lib/ops/normalize.js';
import type { NormalizationReplay } from '../../../lib/ops/NormalizationChanges.js';
import type { UndoRecord } from '../../../undo/index.js';

/** Editor-level FOCUS operation: add an empty shell of the focused FOCUSABLE beside it. */
export class CopyEmpty implements UndoRecord {
  readonly mode = 'focus';

  static run(state: EditorState, position: 'before' | 'after'): CopyEmpty | undefined {
    if (state.isEditing()) return;
    const focus = state.nav.getFocus();
    if (!focus || focus === state.document.root) return;
    const parent = focus.parentElement;
    if (!parent) return;

    const copyEmpty = position === 'before' ? paste.copyEmptyPrevious : paste.copyEmptyNext;
    const element = copyEmpty(focus, state.uniqueAttributes);
    if (!element) return;

    state.eventsEmitter.emitElementChange({ type: 'focusable-inserted', element });
    state.nav.FOCUS(element);

    const changes = normalize(parent);
    return new CopyEmpty(element, createElementDeleteMarker(element.ownerDocument), focus, changes);
  }

  constructor(
    private readonly element: HTMLElement,
    private readonly marker: HTMLElement,
    private readonly priorFocus: HTMLElement,
    private readonly changes: NormalizationReplay
  ) {}

  undo(state: EditorState) {
    this.changes.undo();
    retainElementPosition(this.element, this.marker);
    state.nav.FOCUS(this.priorFocus);
  }

  redo(state: EditorState) {
    restoreRetainedElement(this.element, this.marker);
    this.changes.redo();
    state.nav.FOCUS(this.element);
  }
}
