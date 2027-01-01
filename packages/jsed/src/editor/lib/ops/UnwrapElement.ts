import type { EditorState } from '../EditorState.js';
import {
  redoUnwrapElement,
  undoUnwrapElement,
  unwrapElement,
  type UnwrapElement as UnwrapOperation
} from '../../../lib/ops/focusable/unwrap.js';
import { isLeaf } from '../../../lib/core/dom-rules.js';
import { isInlineFlow, isNavigableFocusable } from '../../../lib/core/taxonomy.js';
import { findClosestFocusableAncestor } from '../../../lib/ops/focusable/find.js';
import { normalize } from '../../../lib/ops/normalize.js';
import type { NormalizationReplay } from '../../../lib/ops/NormalizationChanges.js';
import type { UndoRecord } from '../../../undo/index.js';

/** First navigable child where the wrapper was, else the closest navigable ancestor. */
function findUnwrappedFocus(op: UnwrapOperation, root: HTMLElement): HTMLElement {
  for (let n = op.start.nextSibling; n && n !== op.end; n = n.nextSibling) {
    if (isNavigableFocusable(n)) return n;
  }
  return findClosestFocusableAncestor(op.start.parentElement, root) ?? root;
}

/**
 * Editor-level operation: dissolve the focused inline FOCUSABLE into its parent (undoable).
 *
 * Undo puts the same element back around whatever sits between its retained markers.
 */
export class UnwrapElement implements UndoRecord {
  readonly mode = 'focus';

  static run(state: EditorState): UnwrapElement | undefined {
    if (state.isEditing()) return;
    const focus = state.nav.getFocus();
    if (!focus || focus === state.document.root || !isInlineFlow(focus)) return;
    // A void element has no children, so unwrapping it would delete it.
    if (isLeaf(focus.localName)) return;
    const parent = focus.parentElement;
    if (!parent) return;

    const operation = unwrapElement(focus);
    const changes = normalize(parent);
    const focusTarget = { undo: focus, redo: findUnwrappedFocus(operation, state.document.root) };
    state.nav.FOCUS(focusTarget.redo);
    state.eventsEmitter.emitElementChange({
      type: 'focusable-removed',
      element: focus,
      parent
    });
    return new UnwrapElement(operation, focusTarget, changes);
  }

  constructor(
    private readonly operation: UnwrapOperation,
    private readonly focusTarget: { undo: HTMLElement; redo: HTMLElement },
    private readonly changes: NormalizationReplay
  ) {}

  undo(state: EditorState): void {
    this.changes.undo();
    undoUnwrapElement(this.operation);
    state.nav.FOCUS(this.focusTarget.undo);
  }

  redo(state: EditorState): void {
    redoUnwrapElement(this.operation);
    this.changes.redo();
    state.nav.FOCUS(this.focusTarget.redo);
  }
}
